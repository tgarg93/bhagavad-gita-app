// The support card that follows a crisis message in the Krishna chat (and that
// the "talk to someone now" link opens once the day's questions are spent).
// Lines are resolved for the user's region at render time; each is a direct
// tap-to-call / tap-to-text action. See services/crisisSupport.ts.
import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Linking, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DharmaDesignSystem } from '../constants/DharmaDesignSystem';
import {
  getCrisisResources,
  HELPLINE_DIRECTORY_URL,
  SUPPORT_CARD_TITLE,
  SupportLine,
} from '../services/crisisSupport';

const { colors, spacing, borderRadius } = DharmaDesignSystem;

const open = (url: string) => {
  Linking.openURL(url).catch(() => {
    // No dialer/SMS app (simulator, tablet) — the number is on screen anyway
  });
};

const smsUrl = (line: SupportLine) => {
  if (!line.text) return null;
  if (!line.textBody) return `sms:${line.text}`;
  // iOS uses `&body=`, Android `?body=`
  const sep = Platform.OS === 'ios' ? '&' : '?';
  return `sms:${line.text}${sep}body=${encodeURIComponent(line.textBody)}`;
};

const CrisisSupportCard: React.FC = () => {
  const resources = useMemo(() => getCrisisResources(), []);

  return (
    <View style={styles.card} accessibilityRole="summary">
      <View style={styles.titleRow}>
        <Ionicons name="heart" size={16} color={colors.primary.peacockTeal} />
        <Text style={styles.title}>{SUPPORT_CARD_TITLE}</Text>
      </View>
      <Text style={styles.body}>
        Talking to a real person can help, tonight. These lines are free and confidential.
      </Text>

      {resources.lines.map(line => {
        const sms = smsUrl(line);
        return (
          <View key={line.name} style={styles.line}>
            <Text style={styles.lineName}>{line.name}</Text>
            <Text style={styles.lineDetail}>{line.detail}</Text>
            <View style={styles.actions}>
              {line.call && (
                <TouchableOpacity
                  style={styles.action}
                  onPress={() => open(`tel:${line.call}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`Call ${line.name}`}
                >
                  <Ionicons name="call" size={15} color={colors.neutrals.white} />
                  <Text style={styles.actionText}>Call</Text>
                </TouchableOpacity>
              )}
              {sms && (
                <TouchableOpacity
                  style={[styles.action, styles.actionSecondary]}
                  onPress={() => open(sms)}
                  accessibilityRole="button"
                  accessibilityLabel={`Text ${line.name}`}
                >
                  <Ionicons name="chatbubble" size={15} color={colors.primary.peacockTeal} />
                  <Text style={[styles.actionText, styles.actionTextSecondary]}>Text</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        );
      })}

      <TouchableOpacity onPress={() => open(HELPLINE_DIRECTORY_URL)} accessibilityRole="link">
        <Text style={styles.directory}>
          {resources.lines.length > 0 ? 'Somewhere else? ' : ''}Find a helpline in your country ›
        </Text>
      </TouchableOpacity>
      <Text style={styles.emergency}>{resources.emergency}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.neutrals.white,
    borderRadius: borderRadius.large,
    borderWidth: 1,
    borderColor: 'rgba(0, 121, 107, 0.25)',
    borderLeftWidth: 4,
    borderLeftColor: colors.primary.peacockTeal,
    padding: spacing.md,
    marginLeft: spacing.xl,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  title: {
    flex: 1,
    fontSize: 16,
    lineHeight: 22,
    fontFamily: 'Poppins',
    fontWeight: '600',
    color: colors.neutrals.charcoalBlack,
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: 'Poppins',
    color: colors.neutrals.softAsh,
    marginBottom: spacing.sm,
  },
  line: {
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.neutrals.gentleMist,
  },
  lineName: {
    fontSize: 15,
    lineHeight: 21,
    fontFamily: 'Poppins',
    fontWeight: '600',
    color: colors.neutrals.charcoalBlack,
  },
  lineDetail: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: 'Poppins',
    color: colors.neutrals.charcoalBlack,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary.peacockTeal,
    borderRadius: borderRadius.round,
    paddingVertical: 8,
    paddingHorizontal: spacing.md,
  },
  actionSecondary: {
    backgroundColor: colors.neutrals.white,
    borderWidth: 1,
    borderColor: colors.primary.peacockTeal,
  },
  actionText: {
    fontSize: 14,
    lineHeight: 18,
    fontFamily: 'Poppins',
    fontWeight: '600',
    color: colors.neutrals.white,
  },
  actionTextSecondary: {
    color: colors.primary.peacockTeal,
  },
  directory: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: 'Poppins',
    fontWeight: '600',
    color: colors.primary.peacockTeal,
    marginTop: spacing.sm,
  },
  emergency: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: 'Poppins',
    color: colors.neutrals.softAsh,
    marginTop: spacing.xs,
  },
});

export default CrisisSupportCard;
