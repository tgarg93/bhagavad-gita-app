import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  FlatList,
  Image,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { DharmaColors } from '../constants/colors';
import { DharmaDesignSystem, createTextStyle, createGradientColors } from '../constants/DharmaDesignSystem';
import DharmaSearchHeader from '../components/ui/DharmaSearchHeader';
import { getContentSections, getFeaturedContent, searchContent } from '../data/contentAggregator';
import { hasReaderContent } from '../data/readerContent';
import { collectionForCardId } from '../data/scriptureTexts';
import journeyService from '../services/journeyService';
import { ALL_AUTHORED_ATOMS, DailyAtom, ATOM_TAGS } from '../data/dailyAtoms';
import { searchAtoms } from '../data/search';
import { ContentSection, ContentCard, ContentCategory } from '../types/contentTypes';

// Map a WisdomHub card onto its journey-completion key (null = not tracked)
const journeyIdForCard = (card: ContentCard): string | null => {
  switch (card.category) {
    case 'philosophy': return `concept:${card.id}`;
    case 'deities': return `deity:${card.id}`;
    case 'festivals': return `festival:${card.id}`;
    case 'practices': return `practice:${card.id}`;
    default: return null;
  }
};

// The row of answers that opens Learn: the "Why do we…?" questions people
// actually get asked (the authored pool leads with the ritual-etiquette
// originals and the "always wondered" canon). The full set lives one tap away.
const QUESTION_PREVIEW: DailyAtom[] = ALL_AUTHORED_ATOMS.filter(a => a.type === 'why').slice(0, 12);
const QUESTION_TOTAL = ALL_AUTHORED_ATOMS.length;

const { width } = Dimensions.get('window');
const CARD_WIDTH = width * 0.75;
const CARD_SPACING = DharmaDesignSystem.spacing.md;

const WisdomHubScreen: React.FC = () => {
  const navigation = useNavigation();
  const [sections, setSections] = useState<ContentSection[]>([]);
  const [featuredContent, setFeaturedContent] = useState<ContentCard[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<ContentCard[]>([]);
  const [atomResults, setAtomResults] = useState<DailyAtom[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [completionMap, setCompletionMap] = useState<Record<string, string>>({});

  // Refresh journey completion whenever the tab regains focus
  useFocusEffect(
    React.useCallback(() => {
      journeyService.getCompletionMap().then(setCompletionMap);
    }, [])
  );

  const gitaChaptersDone = Object.keys(completionMap).filter(k => k.startsWith('gita:')).length;

  useEffect(() => {
    loadContent();
  }, []);

  useEffect(() => {
    if (searchQuery.trim()) {
      const results = searchContent(searchQuery);
      setSearchResults(results);
      setAtomResults(searchAtoms(searchQuery));
      setIsSearching(true);
    } else {
      setIsSearching(false);
      setSearchResults([]);
      setAtomResults([]);
    }
  }, [searchQuery]);

  const loadContent = () => {
    setSections(getContentSections());
    setFeaturedContent(getFeaturedContent());
  };

  const handleCardPress = (card: ContentCard) => {
    // Navigate to appropriate detail screen based on category
    switch (card.category) {
      case 'scriptures': {
        if (card.id === 'bhagavad-gita') {
          (navigation as any).navigate('GitaVersePlayer');
          break;
        }
        // Multi-part scriptures with authored content open their contents list
        const collection = collectionForCardId(card.id);
        if (collection) {
          (navigation as any).navigate('ScriptureContents', { collectionId: collection.id });
        } else {
          (navigation as any).navigate('ScriptureDetail', { scriptureId: card.id });
        }
        break;
      }
      case 'festivals':
        // This will open the festival modal from FestivalCalendarScreen
        (navigation as any).navigate('FestivalCalendar', { selectedFestival: card.id });
        break;
      case 'deities':
        // Seed content opens the paged reader (Gita pattern); others the detail screen
        if (hasReaderContent('deity', card.id)) {
          (navigation as any).navigate('ContentReader', { contentType: 'deity', contentId: card.id });
        } else {
          (navigation as any).navigate('DeityDetail', { deityId: card.id });
        }
        break;
      case 'philosophy':
        if (hasReaderContent('concept', card.id)) {
          (navigation as any).navigate('ContentReader', { contentType: 'concept', contentId: card.id });
        } else {
          (navigation as any).navigate('PhilosophyDetail', { conceptId: card.id });
        }
        break;
      case 'practices':
        (navigation as any).navigate('PracticeDetail', { practiceId: card.id });
        break;
      case 'mantras':
        // Prayers open the learn player (paged, verse-by-verse)
        (navigation as any).navigate('PrayerPlayer', { prayerId: card.id });
        break;
      case 'stories':
        // Kathas & Upanishad stories open the paged reader
        (navigation as any).navigate('ContentReader', { contentType: 'story', contentId: card.id });
        break;
      default:
        console.log('Unknown category:', card.category);
    }
  };

  const formatFestivalDate =(date: string, daysUntil: number) => {
    // Local-midnight parse: new Date('YYYY-MM-DD') is UTC, a day early in the Americas
    const [y, m, d] = date.split('-').map(Number);
    const festivalDate = new Date(y, m - 1, d);
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const formattedDate = `${monthNames[festivalDate.getMonth()]} ${festivalDate.getDate()}`;
    
    if (daysUntil === 0) return `${formattedDate} • Today`;
    if (daysUntil === 1) return `${formattedDate} • Tomorrow`;
    if (daysUntil > 0) return `${formattedDate} • in ${daysUntil} days`;
    if (daysUntil === -1) return `${formattedDate} • Yesterday`;
    return `${formattedDate} • ${Math.abs(daysUntil)} days ago`;
  };

  const renderContentCard = ({ item }: { item: ContentCard }) => {
    const getDifficultyColor = (difficulty: string) => {
      switch (difficulty) {
        case 'beginner': return DharmaDesignSystem.colors.primary.turmericYellow;
        case 'intermediate': return DharmaDesignSystem.colors.primary.peacockTeal;
        case 'advanced': return DharmaDesignSystem.colors.primary.deepSaffron;
        default: return DharmaDesignSystem.colors.neutrals.softAsh;
      }
    };

    // Journey decoration: the Gita card shows chapter progress; everything
    // else gets a checkmark once its journey item is complete
    const isGitaCard = item.category === 'scriptures' && item.id === 'bhagavad-gita';
    const journeyId = journeyIdForCard(item);
    const isCompleted = isGitaCard
      ? gitaChaptersDone >= 18
      : journeyId != null && !!completionMap[journeyId];
    const progressValue = isGitaCard
      ? Math.round((gitaChaptersDone / 18) * 100)
      : item.progress ?? 0;

    return (
      <TouchableOpacity 
        style={styles.contentCard}
        onPress={() => handleCardPress(item)}
        activeOpacity={0.8}
      >
        <View style={styles.cardImageContainer}>
          <Image
            source={typeof item.heroImage === 'string' ? { uri: item.heroImage } : item.heroImage}
            style={styles.cardImage}
            defaultSource={{ uri: '/images/default-content.jpg' }}
          />
          <LinearGradient
            colors={['transparent', 'rgba(0,0,0,0.7)']}
            style={styles.cardOverlay}
          />
          

          {/* New Badge */}
          {item.isNew && (
            <View style={styles.newBadge}>
              <Text style={styles.newBadgeText}>NEW</Text>
            </View>
          )}

          {/* Journey completion checkmark */}
          {isCompleted && (
            <View style={styles.completedBadge}>
              <Ionicons name="checkmark" size={16} color="#FFFFFF" />
            </View>
          )}

          {/* Progress Indicator */}
          {!isCompleted && progressValue > 0 && (
            <View style={styles.progressContainer}>
              <View style={styles.progressBar}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${progressValue}%` }
                  ]}
                />
              </View>
              <Text style={styles.progressText}>{progressValue}%</Text>
            </View>
          )}
        </View>

        <View style={styles.cardContent}>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {item.title}
          </Text>
          
          {!!item.sanskritName && (
            <Text style={styles.cardSanskrit} numberOfLines={1}>
              {item.sanskritName}
            </Text>
          )}

          {/* Festival Date for festival category */}
          {item.category === 'festivals' && !!item.festivalDate && item.daysUntil !== undefined && (
            <Text style={styles.festivalDate} numberOfLines={1}>
              {formatFestivalDate(item.festivalDate, item.daysUntil)}
            </Text>
          )}
          
          <Text style={styles.cardDescription} numberOfLines={3}>
            {item.description}
          </Text>
          
          {/* Reading Time */}
          <View style={styles.cardMeta}>
            {!!item.estimatedTime && (
              <View style={styles.readingTimeContainer}>
                <Ionicons name="time-outline" size={14} color={DharmaDesignSystem.colors.primary.deepSaffron} />
                <Text style={styles.readingTimeText}>{item.estimatedTime}</Text>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderSection = (section: ContentSection) => {
    return (
      <View key={section.id} style={styles.section}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleContainer}>
            <Ionicons 
              name={section.icon as any} 
              size={24} 
              color={DharmaDesignSystem.colors.primary.deepSaffron} 
              style={styles.sectionIcon}
            />
            <View style={styles.sectionTitleText}>
              <Text style={styles.sectionTitle}>{section.title}</Text>
              <Text style={styles.sectionDescription}>{section.description}</Text>
            </View>
          </View>
        </View>

        <FlatList
          data={section.cards}
          renderItem={renderContentCard}
          keyExtractor={(item) => item.id}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.cardsContainer}
          snapToInterval={CARD_WIDTH + CARD_SPACING}
          snapToAlignment="start"
          decelerationRate="fast"
        />
      </View>
    );
  };

  const openQuestion = (atom?: DailyAtom, query?: string) =>
    (navigation as any).navigate('Questions', { atomId: atom?.id, query });

  const askKrishna = (prefill: string) =>
    (navigation as any).navigate('MainTabs', { screen: 'Ask Krishna', params: { prefill } });

  const renderQuestionCard = ({ item }: { item: DailyAtom }) => (
    <TouchableOpacity style={styles.questionCard} onPress={() => openQuestion(item)} activeOpacity={0.85}>
      <Text style={styles.questionTag}>{ATOM_TAGS[item.type]}</Text>
      <Text style={styles.questionHook} numberOfLines={4}>{item.hook}</Text>
    </TouchableOpacity>
  );

  const renderQuestionsSection = () => (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <View style={styles.sectionTitleContainer}>
          <Ionicons
            name="help-circle-outline"
            size={24}
            color={DharmaDesignSystem.colors.primary.deepSaffron}
            style={styles.sectionIcon}
          />
          <View style={styles.sectionTitleText}>
            <Text style={styles.sectionTitle}>Questions people ask</Text>
            <Text style={styles.sectionDescription}>Cited answers to what you get asked</Text>
          </View>
        </View>
        <TouchableOpacity onPress={() => openQuestion()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Text style={styles.seeAll}>See all {QUESTION_TOTAL} ›</Text>
        </TouchableOpacity>
      </View>
      <FlatList
        data={QUESTION_PREVIEW}
        renderItem={renderQuestionCard}
        keyExtractor={a => a.id}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.cardsContainer}
      />
    </View>
  );

  // Answers matching the search, as a short list under the content results
  const renderAtomResults = () =>
    atomResults.length > 0 && (
      <View style={styles.searchResultsContainer}>
        <Text style={styles.searchResultsTitle}>Questions & answers ({atomResults.length})</Text>
        {atomResults.slice(0, 5).map(atom => (
          <TouchableOpacity key={atom.id} style={styles.answerRow} onPress={() => openQuestion(atom)}>
            <Text style={styles.answerHook}>{atom.hook}</Text>
            <Ionicons name="chevron-forward" size={18} color={DharmaDesignSystem.colors.neutrals.softAsh} />
          </TouchableOpacity>
        ))}
        {atomResults.length > 5 && (
          <TouchableOpacity onPress={() => openQuestion(undefined, searchQuery)}>
            <Text style={[styles.seeAll, styles.seeAllInline]}>See all {atomResults.length} answers ›</Text>
          </TouchableOpacity>
        )}
      </View>
    );

  const renderAskKrishnaFallback = () => (
    <TouchableOpacity style={styles.askFallback} onPress={() => askKrishna(searchQuery.trim())}>
      <Ionicons name="chatbubble-ellipses-outline" size={18} color={DharmaDesignSystem.colors.primary.peacockTeal} />
      <Text style={styles.askFallbackText} numberOfLines={1}>Ask Krishna: “{searchQuery.trim()}” ›</Text>
    </TouchableOpacity>
  );

  const renderSearchResults = () => {
    if (searchResults.length === 0) return null;
    return (
      <View style={styles.searchResultsContainer}>
        <Text style={styles.searchResultsTitle}>
          Search Results ({searchResults.length})
        </Text>
        <FlatList
          data={searchResults}
          renderItem={renderContentCard}
          keyExtractor={(item) => item.id}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.cardsContainer}
          snapToInterval={CARD_WIDTH + CARD_SPACING}
          snapToAlignment="start"
          decelerationRate="fast"
        />
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <DharmaSearchHeader
        title="Learn"
        searchPlaceholder="Search scriptures, festivals, deities..."
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
      />

      <ScrollView 
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.contentSpacer} />
        {/* Search Results or Regular Content */}
        {isSearching ? (
          searchResults.length > 0 || atomResults.length > 0 ? (
            <>
              {renderAtomResults()}
              {renderSearchResults()}
              {renderAskKrishnaFallback()}
            </>
          ) : (
            <View style={styles.noResultsContainer}>
              <Ionicons name="search" size={48} color={DharmaDesignSystem.colors.neutrals.softAsh} />
              <Text style={styles.noResultsText}>Nothing here yet for "{searchQuery}"</Text>
              <Text style={styles.noResultsSubtext}>Krishna can answer it, or try other words.</Text>
              {renderAskKrishnaFallback()}
            </View>
          )
        ) : (
          <>
            {renderQuestionsSection()}
            {/* Content Sections */}
            {sections.map(renderSection)}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DharmaDesignSystem.colors.neutrals.sandstoneBeige,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: DharmaDesignSystem.spacing.xl,
  },
  contentSpacer: {
    height: DharmaDesignSystem.spacing.sm,
  },
  section: {
    marginBottom: DharmaDesignSystem.spacing.lg,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: DharmaDesignSystem.spacing.lg,
    marginBottom: DharmaDesignSystem.spacing.md,
  },
  sectionTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  sectionTitleText: {
    flex: 1,
  },
  sectionIcon: {
    marginRight: DharmaDesignSystem.spacing.sm,
  },
  sectionTitle: {
    ...DharmaDesignSystem.typography.sizes.headingMD,
    color: DharmaDesignSystem.colors.neutrals.charcoalBlack,
    marginBottom: DharmaDesignSystem.spacing.xs / 2,
  },
  sectionDescription: {
    ...DharmaDesignSystem.typography.sizes.caption,
    color: DharmaDesignSystem.colors.neutrals.softAsh,
    letterSpacing: 0.3,
  },
  cardsContainer: {
    paddingLeft: DharmaDesignSystem.spacing.lg,
    paddingRight: DharmaDesignSystem.spacing.sm,
  },
  contentCard: {
    width: CARD_WIDTH,
    backgroundColor: DharmaDesignSystem.colors.neutrals.white,
    borderRadius: DharmaDesignSystem.borderRadius.large,
    marginRight: CARD_SPACING,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 53, 0.08)',
    ...DharmaDesignSystem.shadows.lifted,
  },
  cardImageContainer: {
    height: 180,
    position: 'relative',
  },
  cardImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  cardOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 80,
  },
  newBadge: {
    position: 'absolute',
    top: DharmaDesignSystem.spacing.sm,
    right: DharmaDesignSystem.spacing.sm,
    backgroundColor: DharmaDesignSystem.colors.sacred.lotusPink,
    borderRadius: DharmaDesignSystem.borderRadius.small,
    paddingHorizontal: DharmaDesignSystem.spacing.xs,
    paddingVertical: DharmaDesignSystem.spacing.xs / 2,
  },
  completedBadge: {
    position: 'absolute',
    top: DharmaDesignSystem.spacing.sm,
    left: DharmaDesignSystem.spacing.sm,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: DharmaDesignSystem.colors.primary.peacockTeal,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  newBadgeText: {
    ...DharmaDesignSystem.typography.sizes.overline,
    color: DharmaDesignSystem.colors.neutrals.white,
    fontSize: 9,
  },
  progressContainer: {
    position: 'absolute',
    bottom: DharmaDesignSystem.spacing.sm,
    left: DharmaDesignSystem.spacing.sm,
    right: DharmaDesignSystem.spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
  },
  progressBar: {
    flex: 1,
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.4)',
    borderRadius: 2,
    marginRight: DharmaDesignSystem.spacing.sm,
  },
  progressFill: {
    height: '100%',
    backgroundColor: DharmaDesignSystem.colors.primary.turmericYellow,
    borderRadius: 2,
  },
  progressText: {
    ...DharmaDesignSystem.typography.sizes.caption,
    fontWeight: '600',
    color: DharmaDesignSystem.colors.neutrals.white,
  },
  cardContent: {
    padding: DharmaDesignSystem.spacing.md,
  },
  cardTitle: {
    ...DharmaDesignSystem.typography.sizes.headingSM,
    fontWeight: '600',
    color: DharmaDesignSystem.colors.neutrals.charcoalBlack,
    marginBottom: DharmaDesignSystem.spacing.xs,
    lineHeight: 22,
  },
  cardSanskrit: {
    ...DharmaDesignSystem.typography.sizes.sacredSmall,
    color: DharmaDesignSystem.colors.primary.turmericYellow,
    marginBottom: DharmaDesignSystem.spacing.sm,
    fontSize: 13,
  },
  cardDescription: {
    ...DharmaDesignSystem.typography.sizes.bodySM,
    color: DharmaDesignSystem.colors.neutrals.softAsh,
    lineHeight: 20,
    marginBottom: DharmaDesignSystem.spacing.sm,
  },
  cardMeta: {
    alignItems: 'flex-end',
  },
  readingTimeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  readingTimeText: {
    ...DharmaDesignSystem.typography.sizes.caption,
    color: DharmaDesignSystem.colors.primary.deepSaffron,
    marginLeft: DharmaDesignSystem.spacing.xs / 2,
    fontSize: 12,
    fontWeight: '500',
  },
  festivalDate: {
    ...DharmaDesignSystem.typography.sizes.caption,
    color: DharmaDesignSystem.colors.primary.peacockTeal,
    marginBottom: DharmaDesignSystem.spacing.xs,
    fontSize: 12,
    fontWeight: '600',
  },
  searchResultsContainer: {
    marginBottom: DharmaDesignSystem.spacing.xl,
  },
  searchResultsTitle: {
    ...DharmaDesignSystem.typography.sizes.headingSM,
    color: DharmaDesignSystem.colors.neutrals.charcoalBlack,
    paddingHorizontal: DharmaDesignSystem.spacing.lg,
    marginBottom: DharmaDesignSystem.spacing.md,
  },
  seeAll: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    color: DharmaDesignSystem.colors.primary.peacockTeal,
    marginLeft: DharmaDesignSystem.spacing.sm,
  },
  seeAllInline: {
    paddingHorizontal: DharmaDesignSystem.spacing.lg,
    paddingTop: DharmaDesignSystem.spacing.xs,
    marginLeft: 0,
  },
  questionCard: {
    width: width * 0.62,
    minHeight: 120,
    marginRight: CARD_SPACING,
    padding: DharmaDesignSystem.spacing.md,
    backgroundColor: DharmaDesignSystem.colors.neutrals.white,
    borderRadius: DharmaDesignSystem.borderRadius.large,
    borderWidth: 1,
    borderColor: 'rgba(230, 81, 0, 0.14)',
    ...DharmaDesignSystem.shadows.soft,
  },
  questionTag: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: DharmaDesignSystem.colors.primary.deepSaffron,
    marginBottom: DharmaDesignSystem.spacing.xs,
  },
  questionHook: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '600',
    color: DharmaDesignSystem.colors.neutrals.charcoalBlack,
  },
  answerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DharmaDesignSystem.spacing.sm,
    marginHorizontal: DharmaDesignSystem.spacing.lg,
    marginBottom: DharmaDesignSystem.spacing.sm,
    padding: DharmaDesignSystem.spacing.md,
    backgroundColor: DharmaDesignSystem.colors.neutrals.white,
    borderRadius: DharmaDesignSystem.borderRadius.large,
    borderWidth: 1,
    borderColor: 'rgba(230, 81, 0, 0.12)',
  },
  answerHook: {
    flex: 1,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    color: DharmaDesignSystem.colors.neutrals.charcoalBlack,
  },
  askFallback: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DharmaDesignSystem.spacing.sm,
    alignSelf: 'stretch',
    justifyContent: 'center',
    marginTop: DharmaDesignSystem.spacing.md,
    marginHorizontal: DharmaDesignSystem.spacing.lg,
    paddingHorizontal: DharmaDesignSystem.spacing.lg,
    paddingVertical: DharmaDesignSystem.spacing.sm,
    borderRadius: DharmaDesignSystem.borderRadius.round,
    borderWidth: 1,
    borderColor: DharmaDesignSystem.colors.primary.peacockTeal,
  },
  askFallbackText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    color: DharmaDesignSystem.colors.primary.peacockTeal,
    flexShrink: 1,
  },
  noResultsContainer: {
    alignItems: 'center',
    paddingVertical: DharmaDesignSystem.spacing.xxl,
    paddingHorizontal: DharmaDesignSystem.spacing.lg,
  },
  noResultsText: {
    ...DharmaDesignSystem.typography.sizes.bodyLG,
    color: DharmaDesignSystem.colors.neutrals.charcoalBlack,
    marginTop: DharmaDesignSystem.spacing.md,
    marginBottom: DharmaDesignSystem.spacing.sm,
    textAlign: 'center',
  },
  noResultsSubtext: {
    ...DharmaDesignSystem.typography.sizes.bodyMD,
    color: DharmaDesignSystem.colors.neutrals.softAsh,
    textAlign: 'center',
    lineHeight: 20,
  },
});

export default WisdomHubScreen;