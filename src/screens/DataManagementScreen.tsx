import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Alert,
  ScrollView,
  Linking,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { DharmaDesignSystem } from '../constants/DharmaDesignSystem';
import LocalStorageService from '../services/localStorageService';
import AnalyticsService from '../services/analyticsService';
import { deleteAccount } from '../services/supabaseClient';
import * as AppleAuthentication from 'expo-apple-authentication';
import {
  AccountInfo,
  SignInProvider,
  getAccountInfo,
  isAppleSignInAvailable,
  signIn,
  appleCodeForDeletion,
  resetAfterDeletion,
} from '../services/authService';

const C = DharmaDesignSystem.colors;
const S = DharmaDesignSystem.spacing;
const R = DharmaDesignSystem.borderRadius;

const PRIVACY_POLICY_URL = 'https://tgarg93.github.io/bhagavad-gita-app/privacy-policy.html';

const DataManagementScreen: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [signingIn, setSigningIn] = useState<SignInProvider | null>(null);

  const refreshAccount = useCallback(async () => {
    setAccount(await getAccountInfo());
  }, []);

  useEffect(() => {
    refreshAccount();
    isAppleSignInAvailable().then(setAppleAvailable);
  }, [refreshAccount]);

  const handleSignIn = async (provider: SignInProvider) => {
    if (signingIn) return;
    setSigningIn(provider);
    const result = await signIn(provider);
    setSigningIn(null);
    await refreshAccount();
    const name = provider === 'apple' ? 'Apple' : 'Google';
    if (result.status === 'linked') {
      Alert.alert("You're signed in", `Your progress is now saved to your ${name} account. If you reinstall or change phones, sign in again to bring it back.`);
    } else if (result.status === 'restored') {
      Alert.alert('Welcome back', 'Your progress from this account has been restored to this device.');
    } else if (result.status === 'error') {
      Alert.alert('Sign-in failed', result.message);
    }
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete account & all data',
      'This permanently erases your progress, reflections, and notes — on this device and on our servers. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete everything',
          style: 'destructive',
          onPress: async () => {
            setLoading(true);
            try {
              // Server first, then local — a returning user must never see
              // stale local data after asking to be deleted.
              // Apple accounts confirm with Apple once more so the server
              // can revoke the Apple token (App Store requirement).
              const appleCode = await appleCodeForDeletion();
              if (appleCode === 'cancel') return;
              const deleted = await deleteAccount(appleCode ? { appleAuthorizationCode: appleCode } : {});
              if (!deleted && account?.signedIn) throw new Error('delete failed');
              await AnalyticsService.clearAnalyticsData();
              Alert.alert('Deleted', 'Your account and all data have been erased.');
              // Wipes this phone and returns to onboarding as a fresh install.
              await resetAfterDeletion();
            } catch {
              Alert.alert('Something went wrong', 'We could not delete your account. Please try again.');
            } finally {
              setLoading(false);
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {/* Plain-language explainer */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Ionicons name="lock-closed" size={18} color={C.primary.peacockTeal} />
            <Text style={styles.cardTitle}>Your data</Text>
          </View>
          <Text style={styles.bodyText}>
            Your progress and reflections stay on this device and are backed up to a
            private, encrypted account. Messages you send to Krishna, and reflections
            Krishna replies to, are processed by Google Gemini to generate replies. We never sell your
            data or show ads.
          </Text>
          <TouchableOpacity onPress={() => Linking.openURL(PRIVACY_POLICY_URL)} hitSlop={8}>
            <Text style={styles.link}>Read the full Privacy Policy →</Text>
          </TouchableOpacity>
        </View>

        {/* Sign in (optional) */}
        {account && (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Ionicons
                name={account.signedIn ? 'checkmark-circle' : 'cloud-upload-outline'}
                size={18}
                color={C.primary.peacockTeal}
              />
              <Text style={styles.cardTitle}>
                {account.signedIn ? 'Signed in' : 'Keep your progress safe'}
              </Text>
            </View>
            {account.signedIn ? (
              <Text style={styles.bodyText}>
                {`Signed in with ${account.provider === 'apple' ? 'Apple' : 'Google'}`}
                {account.email ? ` · ${account.email}` : ''}. Your progress is saved to this
                account. If you reinstall or change phones, sign in again to bring it back.
              </Text>
            ) : (
              <>
                <Text style={styles.bodyText}>
                  Sign in so your progress comes back if you reinstall or change phones.
                  Optional: everything works the same without it.
                </Text>
                <TouchableOpacity
                  style={styles.googleButton}
                  onPress={() => handleSignIn('google')}
                  disabled={!!signingIn}
                  activeOpacity={0.8}
                >
                  {signingIn === 'google' ? (
                    <ActivityIndicator size="small" color={C.neutrals.charcoalBlack} />
                  ) : (
                    <>
                      <Ionicons name="logo-google" size={17} color={C.neutrals.charcoalBlack} />
                      <Text style={styles.googleButtonText}>Continue with Google</Text>
                    </>
                  )}
                </TouchableOpacity>
                {appleAvailable && (
                  <AppleAuthentication.AppleAuthenticationButton
                    buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                    buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                    cornerRadius={R.medium}
                    style={appleButtonStyle}
                    onPress={() => handleSignIn('apple')}
                  />
                )}
              </>
            )}
          </View>
        )}

        {/* Delete */}
        <View style={[styles.card, styles.dangerCard]}>
          <Text style={styles.dangerLabel}>Delete account</Text>
          <Text style={styles.bodyText}>
            Permanently erase your account and everything in it, on this device and on
            our servers. This can't be undone.
          </Text>
          <TouchableOpacity
            style={styles.dangerButton}
            onPress={handleDeleteAccount}
            disabled={loading}
            activeOpacity={0.8}
          >
            {loading ? (
              <ActivityIndicator size="small" color={C.sacred.warningRed} />
            ) : (
              <Text style={styles.dangerButtonText}>Delete account &amp; all data</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

// Same height as the Google button: Apple's review guidance is that Sign in
// with Apple is offered as an equivalent option, not a lesser one.
const appleButtonStyle = { height: 46, marginTop: S.sm } as const;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.neutrals.sandstoneBeige,
  },
  body: {
    padding: S.lg,
    gap: S.md,
  },
  card: {
    backgroundColor: C.neutrals.warmIvory,
    borderRadius: R.large,
    padding: S.md,
    borderLeftWidth: 2,
    borderLeftColor: C.primary.peacockTeal,
  },
  dangerCard: {
    borderLeftColor: C.sacred.warningRed,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: S.sm,
    marginBottom: S.sm,
  },
  cardTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    color: C.neutrals.charcoalBlack,
  },
  bodyText: {
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '400',
    color: C.neutrals.softAsh,
  },
  link: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    color: C.primary.peacockTeal,
    marginTop: S.sm,
  },
  dangerLabel: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    color: C.sacred.warningRed,
    marginBottom: S.sm,
  },
  dangerButton: {
    marginTop: S.md,
    borderWidth: 1.5,
    borderColor: C.sacred.warningRed,
    borderRadius: R.medium,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleButton: {
    marginTop: S.md,
    height: 46,
    flexDirection: 'row',
    gap: S.sm,
    borderWidth: 1.5,
    borderColor: C.neutrals.charcoalBlack,
    borderRadius: R.medium,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  googleButtonText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    color: C.neutrals.charcoalBlack,
  },
  dangerButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: C.sacred.warningRed,
  },
});

export default DataManagementScreen;
