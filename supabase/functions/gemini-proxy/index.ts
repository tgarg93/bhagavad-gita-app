// Authenticated Gemini proxy. The Gemini API key lives ONLY here (supabase
// secrets); the app ships no AI credentials. The gateway enforces a valid
// Supabase JWT before this code runs (verify_jwt = true — anonymous users
// have real JWTs and pass). This is a dumb proxy by design: prompts and the
// Krishna persona stay client-built, so prompt iteration never needs a deploy.
import { createClient } from "jsr:@supabase/supabase-js@2";

const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
// gemini-flash-lite-latest since Dec 2026 (gemini-2.0-flash was retired → 404
// for every request, silently, for months). Rejects thinkingBudget:0. Override
// via the GEMINI_MODEL secret without a redeploy.
const GEMINI_MODEL = Deno.env.get("GEMINI_MODEL") ?? "gemini-flash-lite-latest";
const MINUTE_LIMIT = Number(Deno.env.get("AI_MINUTE_LIMIT") ?? "10");
const DAY_LIMIT = Number(Deno.env.get("AI_DAY_LIMIT") ?? "60");
const MAX_BODY_BYTES = 64_000;

// Server-side Sentry reporting for upstream failures. The app degrades
// gracefully when the proxy fails (fallback bubble, no crash), so without this
// an outage is invisible: the 2026 model retirement 404'd every request for
// four months with zero Sentry signal. Raw envelope POST, no SDK. Events carry
// status/model/Gemini's own error text only — never prompts, replies, or user
// ids (telemetry privacy contract). No-op when SENTRY_DSN is unset.
const SENTRY_DSN = Deno.env.get("SENTRY_DSN") ?? "";
function reportToSentry(kind: string, extra: Record<string, unknown>) {
  if (!SENTRY_DSN) return;
  let endpoint: string;
  try {
    const u = new URL(SENTRY_DSN);
    endpoint = `${u.protocol}//${u.host}/api${u.pathname.replace(/\/$/, "")}/envelope/`;
  } catch {
    return;
  }
  const eventId = crypto.randomUUID().replace(/-/g, "");
  const status = String(extra.status ?? "none");
  const event = {
    event_id: eventId,
    timestamp: Date.now() / 1000,
    platform: "javascript",
    level: "error",
    logger: "gemini-proxy",
    environment: "production",
    message: { formatted: `gemini-proxy ${kind} (status ${status}, model ${GEMINI_MODEL})` },
    // One Sentry issue per failure kind + status, however many users hit it.
    fingerprint: ["gemini-proxy", kind, status],
    tags: { source: "gemini-proxy", kind, upstream_status: status, model: GEMINI_MODEL },
    extra,
  };
  const envelope = [
    JSON.stringify({ event_id: eventId, dsn: SENTRY_DSN, sent_at: new Date().toISOString() }),
    JSON.stringify({ type: "event" }),
    JSON.stringify(event),
  ].join("\n");
  const p = fetch(endpoint, { method: "POST", body: envelope }).catch(() => {});
  // Keep the isolate alive for the report without delaying the response.
  (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } })
    .EdgeRuntime?.waitUntil?.(p);
}

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

// Gemini occasionally answers 503 (overloaded) or 429 (busy) for a moment, and
// the network can drop. Those are worth exactly one more try after a short
// pause; the first real user's first Krishna question was lost to a single 503
// (Dec 2026). Anything else (400 etc.) fails at once: retrying can't fix it.
// A retry only ever follows a response with no usable body, so no one gets a
// doubled or half-repeated answer. A network failure on the last try comes
// back as a synthetic 599 response (NETWORK_FAILED) so callers report it like
// any other upstream error.
const TRANSIENT = new Set([429, 500, 502, 503, 504]);
const RETRY_DELAY_MS = 1000;
const NETWORK_FAILED = 599;
const statusLabel = (s: number) => (s === NETWORK_FAILED ? "network" : s);

async function callGemini(method: string, body: string): Promise<Response> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:${method}`;
  const attempt = () =>
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY },
      body,
    });
  for (let i = 0; ; i++) {
    const last = i === 1;
    try {
      const res = await attempt();
      if (res.ok || last || !TRANSIENT.has(res.status)) return res;
      await res.body?.cancel().catch(() => {});
      console.warn("gemini transient", res.status, "- retrying once");
    } catch (error) {
      if (last) return new Response(String(error), { status: NETWORK_FAILED });
      console.warn("gemini network error - retrying once:", String(error));
    }
    await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!GEMINI_API_KEY) return json({ error: "proxy_not_configured" }, 500);

  // Gateway already verified the JWT signature; we only need the subject.
  const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  let userId: string;
  try {
    userId = JSON.parse(atob(jwt.split(".")[1])).sub;
    if (!userId) throw new Error("no sub");
  } catch {
    return json({ error: "unauthorized" }, 401);
  }

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return json({ error: "payload_too_large" }, 413);
  let body: {
    contents?: unknown;
    generationConfig?: unknown;
    safetySettings?: unknown;
    stream?: boolean;
    warm?: boolean;
  };
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "bad_request" }, 400);
  }

  // Container warm-up: the caller just wants a live instance. Returns before
  // the rate-limit RPC and Gemini so it costs nothing but a cold start.
  if (body.warm === true) return json({ ok: true });

  if (!body.contents) return json({ error: "bad_request" }, 400);

  const { data: allowed, error: rpcError } = await admin.rpc(
    "check_and_increment_ai_usage",
    { p_user_id: userId, p_minute_limit: MINUTE_LIMIT, p_day_limit: DAY_LIMIT },
  );
  if (rpcError) {
    console.error("rate-limit rpc failed:", rpcError.message);
    reportToSentry("rate_limit_rpc_failed", { message: rpcError.message });
    return json({ error: "rate_limit_unavailable" }, 500);
  }
  if (!allowed) return json({ error: "rate_limited" }, 429);

  const geminiBody = JSON.stringify({
    contents: body.contents,
    ...(body.generationConfig ? { generationConfig: body.generationConfig } : {}),
    ...(body.safetySettings ? { safetySettings: body.safetySettings } : {}),
  });

  // Streaming path: pipe Gemini's SSE straight through so the client can render
  // tokens as they arrive. The chat surfaces opt in with { stream: true }; all
  // other callers (reflections, grading, summaries) fall through to the
  // buffered { text } path below, unchanged.
  if (body.stream === true) {
    const stream = await callGemini("streamGenerateContent?alt=sse", geminiBody);
    if (!stream.ok || !stream.body) {
      const detail = await stream.text().catch(() => "");
      console.error("gemini stream error", stream.status, detail.slice(0, 500));
      reportToSentry("upstream_error", { status: statusLabel(stream.status), stream: true, detail: detail.slice(0, 300) });
      return json({ error: "upstream_error", status: statusLabel(stream.status) }, 502);
    }
    return new Response(stream.body, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
      },
    });
  }

  const upstream = await callGemini("generateContent", geminiBody);

  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => "");
    console.error("gemini upstream error", upstream.status, detail.slice(0, 500));
    reportToSentry("upstream_error", { status: statusLabel(upstream.status), stream: false, detail: detail.slice(0, 300) });
    return json({ error: "upstream_error", status: statusLabel(upstream.status) }, 502);
  }

  const result = await upstream.json();
  const text: string = (result?.candidates?.[0]?.content?.parts ?? [])
    .map((p: { text?: string }) => p.text ?? "")
    .join("");
  if (!text) {
    // Safety block or empty candidate — surface the reason, never a blank reply
    const reason = result?.candidates?.[0]?.finishReason ?? result?.promptFeedback?.blockReason ?? "empty";
    return json({ error: "no_content", reason }, 502);
  }
  return json({ text });
});
