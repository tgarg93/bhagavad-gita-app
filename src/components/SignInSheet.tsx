// The one sign-in page (1.1 accounts), used from the welcome screen, the
// onboarding "Save your journey" step and the Profile tab. A full-screen sheet
// with two pages: choose a method → (email only) enter the 6-digit code.
// "Sign up or sign in" is one action: new accounts are created on the fly.
// Design: https://claude.ai/artifact/RKWfAanura5HudHE4huksB (boards 2–3).
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as AppleAuthentication from 'expo-apple-authentication';
import { DharmaDesignSystem } from '../constants/DharmaDesignSystem';
import {
  EmailChallenge,
  SignInOutcome,
  SignInProvider,
  isAppleSignInAvailable,
  signIn,
  startEmailSignIn,
  verifyEmailCode,
} from '../services/authService';

const C = DharmaDesignSystem.colors;
const PRIVACY_URL = 'https://tgarg93.github.io/bhagavad-gita-app/privacy-policy.html';
// No Dharma terms page yet: Apple's standard licence agreement applies.
const TERMS_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';
const CODE_LENGTH = 6;

// Image/size styles typed outside StyleSheet.create (union errors otherwise).
const logoStyle = { width: 40, height: 40 } as const;
const appleButtonStyle = { height: 52, width: '100%' } as const;

interface Props {
  visible: boolean;
  onClose: () => void;
  // Called after a successful sign-in; the sheet closes itself first.
  onDone: (outcome: Extract<SignInOutcome, { status: 'linked' | 'restored' }>) => void;
}

const SignInSheet: React.FC<Props> = ({ visible, onClose, onDone }) => {
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [busy, setBusy] = useState<SignInProvider | 'email' | 'code' | null>(null);
  const [email, setEmail] = useState('');
  const [challenge, setChallenge] = useState<EmailChallenge | null>(null);
  const [code, setCode] = useState('');
  const codeRef = useRef<TextInput>(null);

  useEffect(() => {
    isAppleSignInAvailable().then(setAppleAvailable);
  }, []);

  // Every open starts on page one.
  useEffect(() => {
    if (visible) {
      setChallenge(null);
      setCode('');
      setBusy(null);
    }
  }, [visible]);

  const finish = (result: SignInOutcome) => {
    setBusy(null);
    if (result.status === 'linked' || result.status === 'restored') {
      onClose();
      onDone(result);
    } else if (result.status === 'error') {
      Alert.alert('Sign-in failed', result.message);
    }
  };

  const handleProvider = async (provider: SignInProvider) => {
    if (busy) return;
    setBusy(provider);
    finish(await signIn(provider));
  };

  const handleEmail = async () => {
    if (busy) return;
    setBusy('email');
    const result = await startEmailSignIn(email);
    setBusy(null);
    if (result.status === 'error') {
      Alert.alert('Email sign-in', result.message);
      return;
    }
    setChallenge(result.challenge);
    setCode('');
  };

  const handleCode = async (value: string) => {
    if (!challenge || busy) return;
    setBusy('code');
    const result = await verifyEmailCode(challenge, value);
    if (result.status === 'error') setCode('');
    finish(result);
  };

  const onCodeChange = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, CODE_LENGTH);
    setCode(digits);
    if (digits.length === CODE_LENGTH) handleCode(digits);
  };

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {!challenge ? (
            <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
              <TouchableOpacity
                style={styles.close}
                onPress={onClose}
                accessibilityLabel="Close"
                hitSlop={8}
              >
                <Ionicons name="close" size={24} color={C.neutrals.charcoalBlack} />
              </TouchableOpacity>

              <View style={styles.hero}>
                <View style={styles.logoTile}>
                  <Image source={require('../../assets/dharma-lotus-transparent.png')} style={logoStyle} />
                </View>
                <Text style={styles.title}>Welcome to Dharma</Text>
                <Text style={styles.subtitle}>Sign up or sign in</Text>
              </View>

              <View style={styles.buttons}>
                <TouchableOpacity
                  style={styles.pill}
                  onPress={() => handleProvider('google')}
                  disabled={!!busy}
                  activeOpacity={0.8}
                >
                  {busy === 'google' ? (
                    <ActivityIndicator color={C.neutrals.charcoalBlack} />
                  ) : (
                    <>
                      <Ionicons name="logo-google" size={18} color={C.neutrals.charcoalBlack} />
                      <Text style={styles.pillText}>Continue with Google</Text>
                    </>
                  )}
                </TouchableOpacity>
                {appleAvailable &&
                  (busy === 'apple' ? (
                    <View style={styles.pill}>
                      <ActivityIndicator color={C.neutrals.charcoalBlack} />
                    </View>
                  ) : (
                    <AppleAuthentication.AppleAuthenticationButton
                      buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                      buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE_OUTLINE}
                      cornerRadius={26}
                      style={appleButtonStyle}
                      onPress={() => handleProvider('apple')}
                    />
                  ))}
              </View>

              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>or continue with email</Text>
                <View style={styles.dividerLine} />
              </View>

              <Text style={styles.label}>Email</Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={C.neutrals.softAsh}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="go"
                onSubmitEditing={() => emailValid && handleEmail()}
              />
              <TouchableOpacity
                style={[styles.primary, !emailValid && styles.primaryDisabled]}
                onPress={handleEmail}
                disabled={!emailValid || !!busy}
                activeOpacity={0.85}
              >
                {busy === 'email' ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryText}>Continue</Text>
                )}
              </TouchableOpacity>

              <View style={styles.flex} />
              <Text style={styles.legal}>
                By continuing you agree to our{' '}
                <Text style={styles.legalLink} onPress={() => Linking.openURL(TERMS_URL)}>
                  Terms
                </Text>{' '}
                and{' '}
                <Text style={styles.legalLink} onPress={() => Linking.openURL(PRIVACY_URL)}>
                  Privacy Policy
                </Text>
                .
              </Text>
            </ScrollView>
          ) : (
            <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
              <TouchableOpacity
                style={styles.back}
                onPress={() => setChallenge(null)}
                accessibilityLabel="Back"
                hitSlop={8}
              >
                <Ionicons name="chevron-back" size={24} color={C.neutrals.charcoalBlack} />
              </TouchableOpacity>
              <Text style={[styles.title, styles.codeTitle]}>Check your email</Text>
              <Text style={styles.subtitleLeft}>
                Enter the 6-digit code we sent to{'\n'}
                <Text style={styles.emailStrong}>{challenge.email}</Text>
              </Text>

              {/* One hidden input drives six boxes (keeps iOS one-time-code
                  autofill from the Mail app working). */}
              <TouchableOpacity
                activeOpacity={1}
                style={styles.codeRow}
                onPress={() => codeRef.current?.focus()}
              >
                {Array.from({ length: CODE_LENGTH }).map((_, i) => (
                  <View
                    key={i}
                    style={[styles.codeCell, i === Math.min(code.length, CODE_LENGTH - 1) && styles.codeCellActive]}
                  >
                    <Text style={styles.codeDigit}>{code[i] ?? ''}</Text>
                  </View>
                ))}
              </TouchableOpacity>
              <TextInput
                ref={codeRef}
                value={code}
                onChangeText={onCodeChange}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                maxLength={CODE_LENGTH}
                autoFocus
                style={styles.hiddenInput}
                accessibilityLabel="6-digit code"
              />

              <TouchableOpacity
                style={[styles.primary, code.length < CODE_LENGTH && styles.primaryDisabled]}
                onPress={() => handleCode(code)}
                disabled={code.length < CODE_LENGTH || !!busy}
                activeOpacity={0.85}
              >
                {busy === 'code' ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryText}>Verify</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity style={styles.resend} onPress={handleEmail} disabled={!!busy}>
                <Text style={styles.resendText}>Resend code</Text>
              </TouchableOpacity>
            </ScrollView>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.neutrals.sandstoneBeige },
  flex: { flex: 1 },
  body: { flexGrow: 1, paddingHorizontal: 28, paddingBottom: 24 },
  close: { alignSelf: 'flex-end', width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  back: { width: 44, height: 44, justifyContent: 'center', marginLeft: -10 },
  hero: { alignItems: 'center', marginTop: 24 },
  logoTile: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: C.neutrals.warmIvory,
    borderWidth: 2,
    borderColor: '#C9A227',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    marginTop: 18,
    fontFamily: 'Crimson Text',
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '600',
    color: C.neutrals.charcoalBlack,
  },
  codeTitle: { marginTop: 24, fontSize: 32, lineHeight: 38 },
  subtitle: { marginTop: 4, fontSize: 15, lineHeight: 22, fontWeight: '500', color: '#616161' },
  subtitleLeft: { marginTop: 8, fontSize: 15, lineHeight: 22, color: '#616161' },
  emailStrong: { fontWeight: '600', color: C.neutrals.charcoalBlack },
  buttons: { marginTop: 40, gap: 12 },
  pill: {
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DDD6C6',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  pillText: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: C.neutrals.charcoalBlack },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 28, marginBottom: 20 },
  dividerLine: { flex: 1, height: 1, backgroundColor: '#DDD6C6' },
  dividerText: { fontSize: 13, lineHeight: 18, color: '#6B6B6B' },
  label: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: '#616161', marginLeft: 4, marginBottom: 6 },
  input: {
    height: 52,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#CFC7B5',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    fontSize: 16,
    color: C.neutrals.charcoalBlack,
  },
  primary: {
    marginTop: 14,
    height: 52,
    borderRadius: 26,
    backgroundColor: C.primary.deepSaffron,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryDisabled: { opacity: 0.45 },
  primaryText: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: '#FFFFFF' },
  legal: { marginTop: 24, fontSize: 12, lineHeight: 18, color: '#6B6B6B', textAlign: 'center' },
  legalLink: { fontWeight: '600', color: C.primary.peacockTeal },
  codeRow: { flexDirection: 'row', gap: 8, marginTop: 32, marginBottom: 14 },
  codeCell: {
    flex: 1,
    height: 56,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#CFC7B5',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeCellActive: { borderColor: C.primary.deepSaffron },
  codeDigit: { fontSize: 24, lineHeight: 30, fontWeight: '600', color: C.neutrals.charcoalBlack },
  hiddenInput: { position: 'absolute', opacity: 0, width: 1, height: 1 },
  resend: { marginTop: 8, height: 44, alignItems: 'center', justifyContent: 'center' },
  resendText: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: C.primary.peacockTeal },
});

export default SignInSheet;
