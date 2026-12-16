// One row of the Krishna chat, shared by the Ask Krishna tab and the reader
// chat sheet so both draw the same thing: a normal bubble, the crisis support
// card, or the quiet link to it under the exhausted-quota line.
import React from 'react';
import { Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Bubble } from './Bubble';
import CrisisSupportCard from './CrisisSupportCard';
import { GeminiMessage } from '../services/geminiService';
import { DharmaDesignSystem } from '../constants/DharmaDesignSystem';

const { colors, spacing } = DharmaDesignSystem;

const KrishnaChatMessage: React.FC<{ message: GeminiMessage; onShowSupport: () => void }> = ({
  message,
  onShowSupport,
}) => {
  if (message.kind === 'support') return <CrisisSupportCard />;
  if (message.kind === 'support-link') {
    return (
      <TouchableOpacity onPress={onShowSupport} accessibilityRole="button" style={styles.linkHit}>
        <Text style={styles.link}>{message.text} ›</Text>
      </TouchableOpacity>
    );
  }
  return <Bubble role={message.isUser ? 'user' : 'krishna'} text={message.text} rich />;
};

const styles = StyleSheet.create({
  linkHit: {
    marginLeft: spacing.xl + spacing.md,
    paddingVertical: spacing.xs,
  },
  link: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: 'Poppins',
    fontWeight: '600',
    color: colors.primary.peacockTeal,
  },
});

export default KrishnaChatMessage;
