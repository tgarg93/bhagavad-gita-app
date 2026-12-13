// Optional sign-in (1.1 accounts): Sign in with Apple / Google on top of the
// silent anonymous identity from supabaseClient.
//
// Two paths, both driven by the provider's native ID token (no web redirect):
// 1. LINK — the usual case. The device's anonymous user gains an Apple/Google
//    identity in place (`linkIdentity`), so the user id, every synced row and
//    all local data stay exactly as they are. Nothing to restore.
// 2. RESTORE — that Apple/Google identity already belongs to another user
//    (reinstall, new phone). We switch the session to that user
//    (`signInWithIdToken`) and syncService merges their backed-up rows into
//    local storage. The orphaned anonymous user is simply abandoned.
//
// Signing in is never required; every failure returns a result, never throws.
import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import {
  GoogleSignin,
  isErrorWithCode,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import { supabase, ensureSignedIn } from './supabaseClient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { syncService, SYNC_KEYS } from './syncService';
import LocalStorageService from './localStorageService';

export type SignInProvider = 'apple' | 'google';
export type AccountProvider = SignInProvider | 'email';

export type SignInOutcome =
  | { status: 'linked'; provider: AccountProvider }
  | { status: 'restored'; provider: AccountProvider; keysRestored: number }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

export interface AccountInfo {
  signedIn: boolean; // true = has an Apple/Google/email identity (not just anonymous)
  provider?: AccountProvider;
  email?: string;
}

// OAuth client ids are public identifiers (not secrets). The Web client id is
// what Supabase verifies Google ID tokens against (its `aud`); the iOS client
// id drives the native Google sheet. See docs/product-spec.md → Accounts.
const GOOGLE_WEB_CLIENT_ID =
  '14532456158-589hsh9h6g87mb6scbctfsrmksd29l59.apps.googleusercontent.com';
const GOOGLE_IOS_CLIENT_ID =
  '14532456158-sdkkokkjtuc1mjne2f93t7j6j4drm83d.apps.googleusercontent.com';

let googleConfigured = false;
function configureGoogle(): void {
  if (googleConfigured) return;
  GoogleSignin.configure({
    webClientId: GOOGLE_WEB_CLIENT_ID,
    iosClientId: GOOGLE_IOS_CLIENT_ID,
    scopes: [], // identity only: openid/email/profile come by default
  });
  googleConfigured = true;
}

export async function isAppleSignInAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

export async function getAccountInfo(): Promise<AccountInfo> {
  if (!supabase) return { signedIn: false };
  try {
    const { data } = await supabase.auth.getSession();
    const user = data.session?.user;
    if (!user || user.is_anonymous) return { signedIn: false };
    const identity =
      (user.identities ?? []).find(i => i.provider === 'apple' || i.provider === 'google') ??
      (user.identities ?? []).find(i => i.provider === 'email');
    return {
      signedIn: !!identity || !!user.email,
      provider: (identity?.provider as AccountProvider | undefined) ?? (user.email ? 'email' : undefined),
      email: user.email ?? undefined,
    };
  } catch {
    return { signedIn: false };
  }
}

// Returns the provider's ID token, null if the user cancelled.
async function getIdToken(provider: SignInProvider): Promise<string | null> {
  if (provider === 'apple') {
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
      });
      if (!credential.identityToken) throw new Error('Apple returned no identity token');
      return credential.identityToken;
    } catch (e: any) {
      if (e?.code === 'ERR_REQUEST_CANCELED') return null;
      throw e;
    }
  }

  configureGoogle();
  try {
    await GoogleSignin.hasPlayServices();
    const response = await GoogleSignin.signIn();
    if (response.type === 'cancelled') return null;
    const token = response.data.idToken;
    if (!token) throw new Error('Google returned no ID token');
    return token;
  } catch (e) {
    if (isErrorWithCode(e) && e.code === statusCodes.IN_PROGRESS) return null;
    throw e;
  }
}

function isIdentityTaken(error: { code?: string; message?: string }): boolean {
  return (
    error.code === 'identity_already_exists' ||
    /already (been )?linked|already exists/i.test(error.message ?? '')
  );
}

// ---- Email: 6-digit one-time code, no passwords ----------------------------
//
// Same two paths as Apple/Google. An anonymous user adds the email to itself
// (`updateUser` → code arrives as an "email change"), so it keeps its id. If
// that email already belongs to a Dharma account, we sign in to that account
// with a regular email code instead and restore it. The caller holds the
// returned `EmailChallenge` and passes it back with the code.

export interface EmailChallenge {
  email: string;
  kind: 'link' | 'signin'; // which code type Supabase sent
}

export type EmailStartResult =
  | { status: 'sent'; challenge: EmailChallenge }
  | { status: 'error'; message: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function startEmailSignIn(rawEmail: string): Promise<EmailStartResult> {
  if (!supabase) return { status: 'error', message: 'Accounts are unavailable right now.' };
  const email = rawEmail.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { status: 'error', message: 'Please enter a valid email address.' };
  try {
    await ensureSignedIn();
    const { data } = await supabase.auth.getSession();
    if (data.session?.user?.is_anonymous) {
      const { error } = await supabase.auth.updateUser({ email });
      if (!error) return { status: 'sent', challenge: { email, kind: 'link' } };
      if (error.code !== 'email_exists' && !/already (been )?registered|exists/i.test(error.message)) {
        console.log('[auth] email link failed:', error.code, error.message);
        return { status: 'error', message: emailErrorMessage(error.code) };
      }
    }
    const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    if (error) {
      console.log('[auth] email code failed:', error.code, error.message);
      return { status: 'error', message: emailErrorMessage(error.code) };
    }
    return { status: 'sent', challenge: { email, kind: 'signin' } };
  } catch (e) {
    console.log('[auth] email start error:', e);
    return { status: 'error', message: "We couldn't send a code. Please try again." };
  }
}

export async function verifyEmailCode(
  challenge: EmailChallenge,
  code: string
): Promise<SignInOutcome> {
  if (!supabase) return { status: 'error', message: 'Accounts are unavailable right now.' };
  try {
    const { error } = await supabase.auth.verifyOtp({
      email: challenge.email,
      token: code.trim(),
      type: challenge.kind === 'link' ? 'email_change' : 'email',
    });
    if (error) {
      console.log('[auth] code verify failed:', error.code, error.message);
      return {
        status: 'error',
        message:
          error.code === 'otp_expired'
            ? 'That code has expired or is incorrect. Please check it or send a new one.'
            : 'That code didn’t work. Please check it and try again.',
      };
    }
    if (challenge.kind === 'link') return { status: 'linked', provider: 'email' };
    const keysRestored = await syncService.restoreFromServer();
    return { status: 'restored', provider: 'email', keysRestored };
  } catch (e) {
    console.log('[auth] code verify error:', e);
    return { status: 'error', message: 'Sign-in failed. Please try again.' };
  }
}

function emailErrorMessage(code?: string): string {
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') {
    return 'Too many codes requested. Please wait a minute and try again.';
  }
  return "We couldn't send a code. Please try again.";
}

// Deleting a Sign in with Apple account: Apple requires us to revoke the
// user's Apple token, and the server needs a fresh authorization code to do
// it. Shows the Apple sheet once more. Returns:
//   string    — the code (pass to deleteAccount)
//   null      — not an Apple account, nothing to revoke
//   'cancel'  — the user backed out of the Apple sheet (abort the deletion)
export async function appleCodeForDeletion(): Promise<string | null | 'cancel'> {
  const account = await getAccountInfo();
  if (account.provider !== 'apple') return null;
  try {
    const credential = await AppleAuthentication.signInAsync({ requestedScopes: [] });
    return credential.authorizationCode ?? null;
  } catch (e: any) {
    if (e?.code === 'ERR_REQUEST_CANCELED') return 'cancel';
    console.log('[auth] apple re-auth for deletion failed:', e);
    return null; // still delete; the server just can't revoke
  }
}

// App.tsx registers this so a sign-out can return the app to onboarding
// (the device is a fresh install again) without a restart.
let signedOutListener: (() => void) | null = null;
export function onSignedOut(listener: () => void): void {
  signedOutListener = listener;
}

// Sign out: back up anything unsent, end the session, wipe this phone's copy
// of the account's data (it lives on in the account), start a fresh anonymous
// identity, and send the app back to onboarding. Returns false WITHOUT signing
// out if the final backup couldn't be confirmed (e.g. offline), so nothing is
// lost.
export async function signOut(): Promise<boolean> {
  if (!supabase) return false;
  const flushed = await syncService.flushAndWait();
  if (!flushed) return false;
  try {
    await supabase.auth.signOut();
  } catch (e) {
    console.log('[auth] sign-out error:', e);
  }
  if (googleConfigured) GoogleSignin.signOut().catch(() => {});
  await wipeLocalAccountData();
  await syncService.resetLocalState();
  await ensureSignedIn();
  signedOutListener?.();
  return true;
}

// After the account is deleted on the server: same local reset as sign-out
// (wipe, fresh anonymous identity, back to onboarding) minus the flush.
export async function resetAfterDeletion(): Promise<void> {
  await wipeLocalAccountData();
  await syncService.resetLocalState();
  if (supabase) await supabase.auth.signOut().catch(() => {});
  if (googleConfigured) GoogleSignin.signOut().catch(() => {});
  await ensureSignedIn();
  signedOutListener?.();
}

async function wipeLocalAccountData(): Promise<void> {
  // Every synced key (clearAllData misses several) plus the legacy blobs.
  await AsyncStorage.multiRemove([...SYNC_KEYS]).catch(() => {});
  await LocalStorageService.clearAllData().catch(() => {});
}

export async function signIn(provider: SignInProvider): Promise<SignInOutcome> {
  if (!supabase) return { status: 'error', message: 'Accounts are unavailable right now.' };
  try {
    const token = await getIdToken(provider);
    if (!token) return { status: 'cancelled' };

    await ensureSignedIn();
    const { data: sessionData } = await supabase.auth.getSession();
    const current = sessionData.session?.user;

    // Path 1: upgrade the anonymous user in place.
    if (current?.is_anonymous) {
      const { error } = await supabase.auth.linkIdentity({ provider, token });
      if (!error) return { status: 'linked', provider };
      if (!isIdentityTaken(error)) {
        console.log('[auth] link failed:', error.code, error.message);
        return { status: 'error', message: 'Sign-in failed. Please try again.' };
      }
      // Falls through: this Apple/Google account already has a Dharma account.
    }

    // Path 2: switch to the existing account, then bring its data home.
    const { error } = await supabase.auth.signInWithIdToken({ provider, token });
    if (error) {
      console.log('[auth] sign-in failed:', error.code, error.message);
      return { status: 'error', message: 'Sign-in failed. Please try again.' };
    }
    const keysRestored = await syncService.restoreFromServer();
    return { status: 'restored', provider, keysRestored };
  } catch (e) {
    console.log('[auth] sign-in error:', e);
    return { status: 'error', message: 'Sign-in failed. Please try again.' };
  }
}
