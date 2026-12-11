// The one-time permission card shown in place of the Krishna chat until the
// user allows AI (aiConsentService). Plain words, specific about what leaves the
// device and who receives it — App Review (5.1.2(i)) needs both the disclosure
// and an explicit choice, and users deserve the same.
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Linking, ScrollView, Image } from 'react-native';
import { DharmaDesignSystem } from '../constants/DharmaDesignSystem';
import aiConsentService from '../services/aiConsentService';
import { capture } from '../services/telemetryService';

const C = DharmaDesignSystem.colors;
const PRIVACY_POLICY_URL = 'https://tgarg93.github.io/bhagavad-gita-app/privacy-policy.html';

const avatarStyle = { width: 56, height: 56, borderRadius: 28 } as const;

interface Props {
  /** Where the card is shown — analytics only. */
  source: 'tab' | 'sheet';
  /** "Not now". The sheet closes; the tab just leaves the card up. */
  onDecline?: () => void;
}

const POINTS = [
  'Ask Krishna is an AI, not a person. Its replies come from Google\'s Gemini AI service.',
  'To answer you, Dharma sends Google your message plus a little context so the reply fits you: your first name, the interests and familiarity you chose, what you\'re reading, and reflections of yours that relate to the question.',
  'Google may keep what it receives and use it to improve its AI services, and people at Google may review it. Dharma does not store your chat messages.',
  'The same applies when Krishna replies to your reflections or gives feedback on written answers.',
];

const AiConsentCard: React.FC<Props> = ({ source, onDecline }) => {
  const allow = () => {
    capture('ai_consent_decided', { granted: true, source });
    aiConsentService.grant();
  };
  const decline = () => {
    capture('ai_consent_decided', { granted: false, source });
    onDecline?.();
  };

  return (
    <ScrollView contentContainerStyle={styles.wrap} showsVerticalScrollIndicator={false}>
      <View style={styles.avatarRing}>
        <Image source={require('../../assets/krishna-avatar.png')} style={avatarStyle} />
      </View>
      <Text style={styles.title}>Before you ask Krishna</Text>
      {POINTS.map(point => (
        <View key={point} style={styles.pointRow}>
          <View style={styles.dot} />
          <Text style={styles.pointText}>{point}</Text>
        </View>
      ))}
      <TouchableOpacity style={styles.allowBtn} onPress={allow} accessibilityRole="button">
        <Text style={styles.allowText}>Allow</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.declineBtn} onPress={decline} accessibilityRole="button">
        <Text style={styles.declineText}>Not now</Text>
      </TouchableOpacity>
      <Text style={styles.footnote}>
        You can change this anytime in Settings → Account & data.{' '}
        <Text style={styles.link} onPress={() => Linking.openURL(PRIVACY_POLICY_URL)}>
          Privacy policy
        </Text>
      </Text>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 24,
    paddingVertical: 24,
    alignItems: 'stretch',
  },
  avatarRing: {
    alignSelf: 'center',
    padding: 3,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: C.primary.deepSaffron,
    marginBottom: 14,
  },
  title: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '600',
    color: C.neutrals.charcoalBlack,
    textAlign: 'center',
    marginBottom: 16,
  },
  pointRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: C.primary.deepSaffron,
    marginTop: 8,
    marginRight: 10,
  },
  pointText: {
    flex: 1,
    fontSize: 15,
    lineHeight: 22,
    color: C.neutrals.charcoalBlack,
  },
  allowBtn: {
    marginTop: 12,
    backgroundColor: C.primary.deepSaffron,
    borderRadius: 24,
    paddingVertical: 14,
    alignItems: 'center',
  },
  allowText: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    color: C.neutrals.white,
  },
  declineBtn: {
    marginTop: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  declineText: {
    fontSize: 15,
    lineHeight: 21,
    color: C.neutrals.softAsh,
  },
  footnote: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 17,
    color: C.neutrals.softAsh,
    textAlign: 'center',
  },
  link: {
    color: C.primary.peacockTeal,
    textDecorationLine: 'underline',
  },
});

export default AiConsentCard;
