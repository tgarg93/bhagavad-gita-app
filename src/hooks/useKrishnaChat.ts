// The one Krishna conversation, shared by every surface that renders it —
// the Ask Krishna tab and the reader chat sheet. The geminiService session is
// already a singleton; this hook is the matching singleton for the *screen*
// state around it (init, re-seed policy, quota, error handling), so the two
// surfaces can never drift on when a thread restarts or how the daily limit
// behaves.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import {
  geminiService,
  isAuthError,
  GeminiMessage,
  GeminiChatSession,
} from '../services/geminiService';
import { isChatLimitError, DAILY_CHAT_LIMIT } from '../services/chatQuotaService';
import chatQuotaService from '../services/chatQuotaService';
import { KRISHNA_PERSONA, ERROR_MESSAGES, RATE_LIMITS } from '../config/geminiConfig';
import krishnaContext, { CurrentContent } from '../services/krishnaContextService';
import { detectCrisis, CRISIS_FALLBACK_REPLY, SUPPORT_LINK_TEXT } from '../services/crisisSupport';

// Krishna's one closing line for the day. Derived into displayMessages when
// the quota is spent — never stored, so it disappears on its own after
// midnight and renders identically on every surface. Late at night "a night to
// settle" reads as a brush-off to someone who can't sleep, so it softens.
const QUOTA_BUBBLE_TEXT =
  "You've asked your five for today — a good question deserves a night to settle. I'll be here tomorrow.";
const QUOTA_BUBBLE_TEXT_NIGHT =
  "That was your fifth question for today. Rest if you can, and I'll be here when the day begins.";
const isLateNight = (d: Date) => d.getHours() >= 22 || d.getHours() < 5;
export const quotaBubbleText = (now: Date = new Date()): string =>
  isLateNight(now) ? QUOTA_BUBBLE_TEXT_NIGHT : QUOTA_BUBBLE_TEXT;

const supportCardMessage = (): GeminiMessage => ({
  id: `support-${Date.now()}`,
  text: '',
  isUser: false,
  timestamp: new Date(),
  kind: 'support',
});

// The chat restarts only when the *identity* of what's being read changes —
// not on every page swipe or snippet update. Module-level (not a per-instance
// ref) because two surfaces share one thread: if the sheet seeded the chat,
// the tab must not restart it just because its own stale ref disagrees.
let seededContentKey = '';
// The page snippet Krishna last saw (in the seed context block or a message
// preface). Swiping verse to verse inside one prayer or Gita chapter doesn't
// re-seed the thread, so a changed snippet rides along on the next send.
let lastSeenSnippet = '';
const MAX_PREFACE_SNIPPET = 400;

const coarseContentKey = (c: CurrentContent): string => {
  if (c.type === 'none') return 'none';
  if (c.type === 'verse' || c.type === 'chapter') return `gita:${c.chapter ?? ''}`;
  return `${c.type}:${c.title ?? ''}`;
};

export interface KrishnaChatInitError {
  isAuth: boolean;
  detail: string | null;
}

export interface KrishnaChat {
  session: GeminiChatSession;
  /** session.messages plus the derived quota bubble when today's five are spent */
  displayMessages: GeminiMessage[];
  inputText: string;
  setInputText: (t: string) => void;
  /** Sends inputText (or the given text). Handles quota, typing, and error bubbles. */
  send: (text?: string) => Promise<void>;
  /** Chip tap — fills the input, never auto-sends (protects the daily budget). */
  fillInput: (t: string) => void;
  /** Full re-init: rebuild context block and restart the thread. */
  reinitialize: () => Promise<void>;
  /** Pull the latest session/quota from the singletons (e.g. on focus). */
  refresh: () => Promise<void>;
  isInitialized: boolean;
  initError: KrishnaChatInitError | null;
  discussing: CurrentContent;
  /** null until first load */
  remainingToday: number | null;
  quotaExhausted: boolean;
  /** Appends the crisis support card (the exhausted-state link calls this). */
  showSupport: () => void;
}

export function useKrishnaChat(opts: {
  active: boolean;
  /** Called when a send is attempted before the service is ready (tab shows its key form). */
  onNotReady?: () => void;
}): KrishnaChat {
  const { active, onNotReady } = opts;
  const [session, setSession] = useState<GeminiChatSession>({
    messages: [],
    isActive: false,
    isTyping: false,
  });
  const [inputText, setInputText] = useState('');
  const [isInitialized, setIsInitialized] = useState(false);
  const [initError, setInitError] = useState<KrishnaChatInitError | null>(null);
  const [discussing, setDiscussing] = useState<CurrentContent>({ type: 'none' });
  const [remainingToday, setRemainingToday] = useState<number | null>(null);
  // The in-flight init, so a concurrent caller (an early send) can await it
  // instead of starting a second one or giving up.
  const initRunning = useRef<Promise<void> | null>(null);
  // Coalesces the per-token re-renders during streaming so a fast chunk stream
  // doesn't thrash React.
  const lastTokenRenderRef = useRef(0);

  const loadQuota = useCallback(async () => {
    setRemainingToday(await chatQuotaService.getRemainingToday());
  }, []);

  const reinitialize = useCallback((): Promise<void> => {
    if (initRunning.current) return initRunning.current;
    const run = (async () => {
      try {
        await geminiService.autoInitialize();
        const contextBlock = await krishnaContext.buildContextBlock();
        const current = krishnaContext.getCurrentContent();
        seededContentKey = coarseContentKey(current);
        lastSeenSnippet = current.snippet ?? '';
        setDiscussing(current);
        geminiService.startKrishnaChat(contextBlock);
        krishnaContext.maybeRefreshSummary();
        setSession(geminiService.getCurrentSession());
        setIsInitialized(true);
        setInitError(null);
      } catch (error) {
        console.error('Failed to initialize chat:', error);
        setInitError({
          isAuth: isAuthError(error),
          detail: error instanceof Error ? error.message : String(error),
        });
      } finally {
        initRunning.current = null;
      }
      await loadQuota();
    })();
    initRunning.current = run;
    return run;
  }, [loadQuota]);

  const refresh = useCallback(async () => {
    if (geminiService.isReady()) {
      setSession(geminiService.getCurrentSession());
      setIsInitialized(true);
      setInitError(null);
      setDiscussing(krishnaContext.getCurrentContent());
    }
    await loadQuota();
  }, [loadQuota]);

  // Init / re-seed while this surface is the active one. A content-identity
  // change restarts the thread; anything else just refreshes from the shared
  // singletons (picking up messages the other surface sent).
  useEffect(() => {
    if (!active) return;
    // Wake a cold edge instance the moment the surface opens, so the first send
    // lands on a warm one. Costs nothing upstream.
    geminiService.warmProxy();
    const current = krishnaContext.getCurrentContent();
    if (!isInitialized && !initError) {
      reinitialize();
    } else if (
      isInitialized &&
      current.type !== 'none' &&
      coarseContentKey(current) !== seededContentKey
    ) {
      reinitialize();
    } else if (isInitialized) {
      refresh();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const send = useCallback(
    async (text?: string) => {
      const messageText = (typeof text === 'string' ? text : inputText).trim();
      if (!messageText) return;

      // A send that beats the first connect (tapping a suggestion the moment the
      // tab opens) waits for it instead of failing.
      if (!isInitialized || !geminiService.isReady()) {
        await reinitialize();
        if (!geminiService.isReady()) {
          onNotReady?.();
          return;
        }
      }

      if (messageText.length > RATE_LIMITS.maxMessageLength) {
        Alert.alert('Error', ERROR_MESSAGES.MESSAGE_TOO_LONG);
        return;
      }

      // Distress always gets an answer and the support card, whatever the
      // quota or the model does (services/crisisSupport.ts).
      const crisis = detectCrisis(messageText);

      const now = krishnaContext.getCurrentContent();
      const snippet = now.snippet ?? '';
      const modelPreface =
        snippet && snippet !== lastSeenSnippet
          ? `(They are now looking at: "${snippet.slice(0, MAX_PREFACE_SNIPPET)}")`
          : undefined;

      setInputText('');
      try {
        setSession(prev => ({ ...prev, isTyping: true }));
        // onToken fires as the reply streams in; throttle the re-renders and
        // always flush the final state right after the await below.
        const onToken = () => {
          const now = Date.now();
          if (now - lastTokenRenderRef.current < 60) return;
          lastTokenRenderRef.current = now;
          setSession(geminiService.getCurrentSession());
        };
        await geminiService.sendMessage(messageText, onToken, { bypassQuota: crisis, modelPreface });
        if (modelPreface) lastSeenSnippet = snippet;
        if (crisis) geminiService.appendLocalMessage(supportCardMessage());
        setSession(geminiService.getCurrentSession());
        setRemainingToday(await chatQuotaService.getRemainingToday());
      } catch (error) {
        if (crisis) {
          // Model down, rate-limited, or safety-blocked: never the generic
          // apology here. Krishna's authored reply, then the card.
          console.warn('Crisis message send failed; using authored reply:', error);
          geminiService.appendLocalMessage(
            {
              id: `krishna-fallback-${Date.now()}`,
              text: CRISIS_FALLBACK_REPLY,
              isUser: false,
              timestamp: new Date(),
            },
            messageText
          );
          geminiService.appendLocalMessage(supportCardMessage());
          setSession(geminiService.getCurrentSession());
          return;
        }
        if (isChatLimitError(error)) {
          // Blocked before any mutation (stale counter, midnight race, the
          // other surface spent the last one): give the typed text back and
          // flip to the exhausted state — no apology bubble.
          setSession(prev => ({ ...prev, isTyping: false }));
          setInputText(messageText);
          setRemainingToday(0);
          return;
        }
        console.error('Error sending message:', error);
        const errorMessage: GeminiMessage = {
          id: `error-${Date.now()}`,
          text: 'I apologize, but I am having trouble responding right now. Please try again in a moment.',
          isUser: false,
          timestamp: new Date(),
        };
        setSession(prev => ({
          ...prev,
          isTyping: false,
          messages: [...prev.messages, errorMessage],
        }));
      }
    },
    [inputText, isInitialized, onNotReady, reinitialize]
  );

  const fillInput = useCallback((t: string) => setInputText(t), []);

  // Once the five are spent the input locks, so the support card must stay one
  // tap away: a quiet link under the closing line that opens into the card in
  // place. (Derived, like the closing line — nothing stored.)
  const [supportOpen, setSupportOpen] = useState(false);
  const showSupport = useCallback(() => setSupportOpen(true), []);

  const quotaExhausted = remainingToday === 0;
  const displayMessages = quotaExhausted
    ? [
        ...session.messages,
        {
          id: 'quota-msg',
          text: quotaBubbleText(),
          isUser: false,
          timestamp: new Date(),
        } as GeminiMessage,
        {
          id: supportOpen ? 'quota-support-card' : 'quota-support-link',
          text: supportOpen ? '' : SUPPORT_LINK_TEXT,
          isUser: false,
          timestamp: new Date(),
          kind: supportOpen ? 'support' : 'support-link',
        } as GeminiMessage,
      ]
    : session.messages;

  return {
    session,
    displayMessages,
    inputText,
    setInputText,
    send,
    fillInput,
    reinitialize,
    refresh,
    isInitialized,
    initError,
    discussing,
    remainingToday,
    quotaExhausted,
    showSupport,
  };
}

// Suggested chips, shared so both surfaces stay in step. The tab keeps its
// historical behavior exactly; the sheet leads with one page-aware question
// built from what's being read right now.
export function buildSuggestedChips(
  discussing: CurrentContent,
  todaysPrompt: string,
  surface: 'tab' | 'sheet'
): string[] {
  if (discussing.type === 'verse') {
    return [
      'Explain this verse to me',
      'How does this apply to my life right now?',
      'What should I take away from this chapter?',
    ];
  }
  const base = [todaysPrompt, ...KRISHNA_PERSONA.conversationStarters];
  if (surface === 'sheet') {
    const pageAware =
      discussing.type === 'prayer' && discussing.title
        ? `What does the ${discussing.title} mean?`
        : discussing.type !== 'none' && discussing.title
        ? `Tell me more about ${discussing.title}`
        : null;
    if (pageAware) return [pageAware, ...base.slice(0, 2)];
    return base.slice(0, 3);
  }
  return base;
}

export { DAILY_CHAT_LIMIT };
