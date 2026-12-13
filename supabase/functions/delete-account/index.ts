// Account deletion (App Store Guideline 5.1.1(v)). The gateway enforces a valid
// Supabase JWT before this runs (verify_jwt = true); we take the subject from
// it and hard-delete that user with the service role. The `on delete cascade`
// FKs on user_data and ai_usage wipe all of the user's rows automatically, so
// deleting the auth user is the single source of truth for "erase me".
//
// Sign in with Apple users (1.1): Apple also requires us to revoke the user's
// Apple token on deletion. Supabase doesn't keep Apple refresh tokens, so the
// app re-prompts Apple at delete time and sends a fresh `appleAuthorizationCode`;
// we exchange it for a refresh token and revoke that (Apple's documented flow:
// /auth/token then /auth/revoke). Revocation is best-effort: a failure is
// logged and reported, but never blocks the deletion the user asked for.
//
// Secrets (set once with `supabase secrets set`): APPLE_SIWA_KEY_ID and
// APPLE_SIWA_PRIVATE_KEY (the .p8 contents of a key with Sign in with Apple
// enabled). Team and client ids are public and live here.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { importPKCS8, SignJWT } from "npm:jose@5";

const APPLE_TEAM_ID = "B283W9K3S5";
const APPLE_CLIENT_ID = "com.tushargarg.dharma"; // native app: the bundle id

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

// Apple's client_secret is a short-lived ES256 JWT signed with the .p8 key.
async function appleClientSecret(): Promise<string | null> {
  const keyId = Deno.env.get("APPLE_SIWA_KEY_ID");
  const pem = Deno.env.get("APPLE_SIWA_PRIVATE_KEY");
  if (!keyId || !pem) return null;
  const key = await importPKCS8(pem.replace(/\\n/g, "\n"), "ES256");
  return await new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: keyId })
    .setIssuer(APPLE_TEAM_ID)
    .setSubject(APPLE_CLIENT_ID)
    .setAudience("https://appleid.apple.com")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(key);
}

async function revokeAppleToken(authorizationCode: string): Promise<string> {
  const secret = await appleClientSecret();
  if (!secret) return "not_configured";

  const tokenRes = await fetch("https://appleid.apple.com/auth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: APPLE_CLIENT_ID,
      client_secret: secret,
      code: authorizationCode,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) {
    // Apple's error code tells a bad key (invalid_client) from a bad or
    // expired code (invalid_grant) — no token or user data in it.
    const err = await tokenRes.json().catch(() => ({}));
    return `token_${tokenRes.status}_${err.error ?? "unknown"}`;
  }
  const tokens = await tokenRes.json();
  const token = tokens.refresh_token ?? tokens.access_token;
  if (!token) return "no_token";

  const revokeRes = await fetch("https://appleid.apple.com/auth/revoke", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: APPLE_CLIENT_ID,
      client_secret: secret,
      token,
      token_type_hint: tokens.refresh_token ? "refresh_token" : "access_token",
    }),
  });
  return revokeRes.ok ? "revoked" : `revoke_${revokeRes.status}`;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  // Gateway already verified the JWT signature; we only need the subject. A
  // caller can therefore only ever delete THEIR OWN account.
  const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  let userId: string;
  try {
    userId = JSON.parse(atob(jwt.split(".")[1])).sub;
    if (!userId) throw new Error("no sub");
  } catch {
    return json({ error: "unauthorized" }, 401);
  }

  let appleRevocation: string | undefined;
  try {
    const body = await req.json().catch(() => ({}));
    if (typeof body?.appleAuthorizationCode === "string" && body.appleAuthorizationCode) {
      appleRevocation = await revokeAppleToken(body.appleAuthorizationCode);
      if (appleRevocation !== "revoked") {
        console.error("apple revocation failed:", appleRevocation);
      }
    }
  } catch (e) {
    appleRevocation = "error";
    console.error("apple revocation error:", (e as Error).message);
  }

  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) {
    console.error("delete-account failed:", error.message);
    return json({ error: "delete_failed" }, 500);
  }
  return json({ deleted: true, appleRevocation });
});
