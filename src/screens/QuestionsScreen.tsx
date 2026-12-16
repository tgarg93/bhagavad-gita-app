// "Questions people ask" — every authored Daily Chai answer, on demand.
//
// Until Dec 2026 the app's 129 authored atoms (80 of them "Why do we…?") could
// only be met one per day in the rotation: a parent whose child asked "why
// does Ganesha have an elephant head?" had no way to find the answer the app
// already held, and a bride-to-be met the saptapadi card a month after her
// wedding. This screen lists them all, filterable by kind and searchable, and
// opens each as the same Daily Chai card (cited, ▶ to hear it, the citation
// linking to the text) plus a hand-off to Ask Krishna.
//
// Params: { atomId?: string } opens with that answer expanded at the top
// (festival pages and Learn search link here); { query?: string } prefills
// the filter.
import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { DharmaDesignSystem } from '../constants/DharmaDesignSystem';
import { ALL_AUTHORED_ATOMS, AtomType, DailyAtom } from '../data/dailyAtoms';
import { searchAtoms } from '../data/search';
import DailyChaiCard, { speakableSequence } from '../components/DailyChaiCard';
import { navigateToContentRef } from '../data/journeyPath';
import { AudioNarrationService } from '../services/audioNarrationService';

type Filter = 'all' | AtomType;

// The kinds worth browsing on demand, in the order a curious reader wants them
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'why', label: 'Why do we…?' },
  { key: 'compare', label: 'Across traditions' },
  { key: 'story', label: 'Stories' },
  { key: 'word', label: 'Words' },
  { key: 'saying', label: 'Sayings' },
  { key: 'question', label: 'To sit with' },
];

const QuestionsScreen: React.FC = () => {
  const navigation = useNavigation();
  const route = useRoute();
  const params = (route.params as { atomId?: string; query?: string }) || {};
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState(params.query ?? '');
  const [openId, setOpenId] = useState<string | null>(params.atomId ?? null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const audio = React.useRef(AudioNarrationService.getInstance()).current;

  useEffect(() => {
    if (params.atomId) setOpenId(params.atomId);
  }, [params.atomId]);

  // Leaving the screen stops a card that's speaking
  useFocusEffect(
    useCallback(() => () => {
      audio.stopSpeaking();
      setSpeakingId(null);
    }, [audio])
  );

  const list = useMemo(() => {
    let atoms: DailyAtom[] = query.trim() ? searchAtoms(query) : ALL_AUTHORED_ATOMS;
    if (filter !== 'all') atoms = atoms.filter(a => a.type === filter);
    // A deep-linked answer leads the list
    if (params.atomId && !query.trim()) {
      const target = atoms.find(a => a.id === params.atomId);
      if (target) atoms = [target, ...atoms.filter(a => a !== target)];
    }
    return atoms;
  }, [filter, query, params.atomId]);

  const toggleAudio = async (atom: DailyAtom) => {
    if (speakingId === atom.id) {
      await audio.stopSpeaking();
      setSpeakingId(null);
      return;
    }
    await audio.stopSpeaking();
    setSpeakingId(atom.id);
    try {
      await audio.speakSequence(speakableSequence(atom), () => setSpeakingId(null));
    } catch {
      setSpeakingId(null);
    }
  };

  const askKrishna = (atom: DailyAtom) => {
    (navigation as any).navigate('MainTabs', {
      screen: 'Ask Krishna',
      params: { prefill: atom.krishnaPrompt },
    });
  };

  const renderItem = ({ item }: { item: DailyAtom }) => {
    const open = openId === item.id;
    return (
      <View style={styles.item}>
        <TouchableOpacity
          style={styles.row}
          onPress={() => setOpenId(open ? null : item.id)}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
        >
          <Text style={styles.rowHook}>{item.hook}</Text>
          <Ionicons
            name={open ? 'chevron-up' : 'chevron-down'}
            size={20}
            color={DharmaDesignSystem.colors.neutrals.softAsh}
          />
        </TouchableOpacity>
        {open && (
          <View style={styles.expanded}>
            <DailyChaiCard
              atom={item}
              standalone
              speaking={speakingId === item.id}
              onToggleAudio={() => toggleAudio(item)}
              onOpenSource={
                item.sourceRef ? () => navigateToContentRef(navigation, item.sourceRef!) : undefined
              }
            />
            <TouchableOpacity style={styles.askRow} onPress={() => askKrishna(item)}>
              <Text style={styles.askText}>Ask Krishna about this ›</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={colors.primary.deepSaffron} />
        </TouchableOpacity>
        <Text style={styles.topBarTitle} numberOfLines={1}>
          Questions people ask
        </Text>
        <View style={styles.backBtn} />
      </View>

      <FlatList
        data={list}
        keyExtractor={a => a.id}
        renderItem={renderItem}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View>
            <View style={styles.searchBox}>
              <Ionicons name="search" size={18} color={colors.neutrals.softAsh} />
              <TextInput
                style={styles.searchInput}
                value={query}
                onChangeText={setQuery}
                placeholder="Search the questions"
                placeholderTextColor={colors.neutrals.softAsh}
                returnKeyType="search"
                autoCorrect={false}
              />
              {!!query && (
                <TouchableOpacity onPress={() => setQuery('')} accessibilityLabel="Clear search">
                  <Ionicons name="close-circle" size={18} color={colors.neutrals.softAsh} />
                </TouchableOpacity>
              )}
            </View>
            <FlatList
              data={FILTERS}
              horizontal
              keyExtractor={f => f.key}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filters}
              renderItem={({ item: f }) => (
                <TouchableOpacity
                  style={[styles.filterChip, filter === f.key && styles.filterChipOn]}
                  onPress={() => setFilter(f.key)}
                >
                  <Text style={[styles.filterText, filter === f.key && styles.filterTextOn]}>{f.label}</Text>
                </TouchableOpacity>
              )}
            />
            <Text style={styles.count}>
              {list.length} {list.length === 1 ? 'answer' : 'answers'} · each one cited
            </Text>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No answer here yet.</Text>
            {!!query.trim() && (
              <TouchableOpacity
                onPress={() =>
                  (navigation as any).navigate('MainTabs', { screen: 'Ask Krishna', params: { prefill: query.trim() } })
                }
              >
                <Text style={styles.askText}>Ask Krishna instead ›</Text>
              </TouchableOpacity>
            )}
          </View>
        }
      />
    </SafeAreaView>
  );
};

const { colors, spacing, borderRadius, shadows } = DharmaDesignSystem;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.neutrals.sandstoneBeige },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(230, 81, 0, 0.12)',
  },
  backBtn: { width: 40, padding: spacing.xs },
  topBarTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    color: colors.neutrals.charcoalBlack,
  },
  listContent: { paddingBottom: spacing.xxl },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.neutrals.white,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    borderColor: colors.neutrals.gentleMist,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    lineHeight: 20,
    paddingVertical: 4,
    color: colors.neutrals.charcoalBlack,
  },
  filters: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm },
  filterChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    borderColor: 'rgba(230, 81, 0, 0.25)',
    backgroundColor: colors.neutrals.white,
  },
  filterChipOn: { backgroundColor: colors.primary.deepSaffron, borderColor: colors.primary.deepSaffron },
  filterText: { fontSize: 14, lineHeight: 18, fontWeight: '600', color: colors.primary.deepSaffron },
  filterTextOn: { color: colors.neutrals.white },
  count: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.neutrals.softAsh,
  },
  item: { marginHorizontal: spacing.lg, marginBottom: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.neutrals.warmIvory,
    borderRadius: borderRadius.large,
    ...shadows.soft,
  },
  rowHook: {
    flex: 1,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    color: colors.neutrals.charcoalBlack,
  },
  expanded: { marginTop: spacing.sm },
  askRow: { paddingVertical: spacing.sm, alignItems: 'flex-end' },
  askText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    color: colors.primary.peacockTeal,
  },
  empty: { alignItems: 'center', padding: spacing.xl, gap: spacing.sm },
  emptyText: { fontSize: 15, lineHeight: 20, color: colors.neutrals.softAsh },
});

export default QuestionsScreen;
