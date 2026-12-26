import React, { useState, useMemo, useCallback, useDeferredValue } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, FlatList, StyleSheet, StatusBar, Alert, Image, ListRenderItemInfo } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAppTheme } from '../../context/ThemeContext';
import { ThemeColors } from '../../theme/colors';
import { FontFamily } from '../../theme/typography';
import { TextSummaryStyle } from '../../services/api';
import { RootStackParamList } from '../../types/navigation.types';
import { TextSummaryModal } from './components/TextSummaryModal';
import {
  SavedTextSummaryItem,
  SavedViewMode,
  loadSavedSummaries,
  togglePinSummary,
  deleteSavedSummary,
  loadPreferredViewMode,
  savePreferredViewMode,
  formatSavedDate,
} from './savedSummariesStorage';
import { estimateMinutesSaved } from './spaceCatalog';

type LibraryFilter = 'all' | 'pinned' | 'text' | 'url' | 'ocr' | 'doc';
type Props = NativeStackScreenProps<RootStackParamList, 'SavedSummaries'>;

const STYLE_BADGE_MAP: Record<
  TextSummaryStyle,
  { label: string; colorLight: string; bgLight: string; colorDark: string; bgDark: string }
> = {
  tldr: {
    label: 'TL;DR',
    colorLight: '#0284C7',
    bgLight: '#E0F2FE',
    colorDark: '#38BDF8',
    bgDark: 'rgba(56, 189, 248, 0.18)',
  },
  bullets: {
    label: 'Bullets',
    colorLight: '#6C47FF',
    bgLight: '#EDE9FF',
    colorDark: '#A78BFA',
    bgDark: 'rgba(139, 108, 255, 0.20)',
  },
  actions: {
    label: 'Actions',
    colorLight: '#D97706',
    bgLight: '#FEF3C7',
    colorDark: '#FBBF24',
    bgDark: 'rgba(245, 158, 11, 0.18)',
  },
  eli5: {
    label: 'ELI5',
    colorLight: '#059669',
    bgLight: '#D1FAE5',
    colorDark: '#34D399',
    bgDark: 'rgba(16, 185, 129, 0.18)',
  },
};

function getStyleColors(style: TextSummaryStyle, isDark: boolean) {
  const meta = STYLE_BADGE_MAP[style] || STYLE_BADGE_MAP.tldr;
  return {
    label: meta.label,
    color: isDark ? meta.colorDark : meta.colorLight,
    bg: isDark ? meta.bgDark : meta.bgLight,
  };
}

interface CardProps {
  item: SavedTextSummaryItem;
  colors: ThemeColors;
  isDark: boolean;
  onSelect: (item: SavedTextSummaryItem) => void;
  onTogglePin: (id: string) => void;
}

const SummaryGridCard = React.memo<CardProps>(({ item, colors, isDark, onSelect, onTogglePin }) => {
  const sc = getStyleColors(item.style, isDark);
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => onSelect(item)}
      style={[
        styles.gridCard,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}>
      <View style={styles.gridTop}>
        <View style={[styles.styleBadge, { backgroundColor: sc.bg }]}>
          <Text style={[styles.styleBadgeText, { color: sc.color }]}>{sc.label}</Text>
        </View>
        <TouchableOpacity
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          onPress={() => onTogglePin(item.id)}>
          <Text
            style={[
              styles.pinGlyph,
              { color: item.pinned ? '#F59E0B' : colors.textMuted },
            ]}>
            {item.pinned ? '★' : '☆'}
          </Text>
        </TouchableOpacity>
      </View>

      <Text style={[styles.gridTitle, { color: colors.textPrimary }]} numberOfLines={2}>
        {item.title}
      </Text>
      <Text style={[styles.gridPreview, { color: colors.textSecondary }]} numberOfLines={3}>
        {item.overview}
      </Text>

      <View style={[styles.gridFooter, { borderTopColor: colors.border }]}>
        <Text style={[styles.metaSmall, { color: colors.success, fontFamily: FontFamily.bold }]}>
          {estimateMinutesSaved(item.wordCount)}m saved
        </Text>
        <Text style={[styles.metaSmall, { color: colors.textMuted }]}>
          {formatSavedDate(item.createdAt)}
        </Text>
      </View>
    </TouchableOpacity>
  );
});

const SummaryListCard = React.memo<CardProps>(({ item, colors, isDark, onSelect, onTogglePin }) => {
  const sc = getStyleColors(item.style, isDark);
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => onSelect(item)}
      style={[
        styles.listCard,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}>
      <View style={[styles.listIcon, { backgroundColor: sc.bg }]}>
        <Text style={[styles.listIconText, { color: sc.color }]}>
          {item.sourceType === 'url'
            ? '↗'
            : item.sourceType === 'ocr'
            ? '◎'
            : item.sourceType === 'doc'
            ? '▤'
            : 'T'}
        </Text>
      </View>

      <View style={styles.listBody}>
        <View style={styles.listTitleRow}>
          <Text style={[styles.listTitle, { color: colors.textPrimary }]} numberOfLines={1}>
            {item.title}
          </Text>
          <TouchableOpacity
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={() => onTogglePin(item.id)}>
            <Text
              style={[
                styles.pinGlyph,
                { color: item.pinned ? '#F59E0B' : colors.textMuted },
              ]}>
              {item.pinned ? '★' : '☆'}
            </Text>
          </TouchableOpacity>
        </View>
        <Text style={[styles.listPreview, { color: colors.textSecondary }]} numberOfLines={2}>
          {item.overview}
        </Text>
        <View style={styles.listMetaRow}>
          <Text style={[styles.metaBold, { color: sc.color }]}>{sc.label}</Text>
          <Text style={[styles.metaSmall, { color: colors.textMuted }]}>·</Text>
          <Text style={[styles.metaSmall, { color: colors.textMuted }]}>
            {item.wordCount.toLocaleString()} words
          </Text>
          <Text style={[styles.metaSmall, { color: colors.textMuted }]}>·</Text>
          <Text style={[styles.metaSmall, { color: colors.textMuted }]}>
            {formatSavedDate(item.createdAt)}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
});

const keyExtractor = (item: SavedTextSummaryItem) => item.id;

export const SavedSummariesScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, isDark, accentTheme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const accent = isDark ? '#38BDF8' : '#0284C7';
  const accentSoft = isDark ? 'rgba(56, 189, 248, 0.18)' : '#E0F2FE';

  const [items, setItems] = useState<SavedTextSummaryItem[]>([]);
  const [viewMode, setViewMode] = useState<SavedViewMode>('grid');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [selectedItem, setSelectedItem] = useState<SavedTextSummaryItem | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadSavedSummaries().then(setItems).catch(() => {});
      loadPreferredViewMode().then(setViewMode).catch(() => {});
    }, [])
  );

  const handleChangeViewMode = useCallback((mode: SavedViewMode) => {
    setViewMode(mode);
    savePreferredViewMode(mode).catch(() => {});
  }, []);

  const handleTogglePin = useCallback(async (id: string) => {
    const next = await togglePinSummary(id);
    setItems(next);
    setSelectedItem((prev) =>
      prev && prev.id === id ? next.find((it) => it.id === id) || null : prev
    );
  }, []);

  const handleDelete = useCallback((id: string) => {
    Alert.alert('Delete Summary?', 'This saved summary will be removed from your library.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const next = await deleteSavedSummary(id);
          setItems(next);
          setSelectedItem(null);
        },
      },
    ]);
  }, []);

  // Pre-compute sorted list + lowercase search index once per items mutation
  const indexedItems = useMemo(() => {
    const sorted = [...items].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
    return sorted.map((item) => ({
      item,
      searchText: [item.title, item.overview, ...item.bullets, ...item.actionItems]
        .join(' ')
        .toLowerCase(),
    }));
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const out: SavedTextSummaryItem[] = [];
    for (let i = 0; i < indexedItems.length; i++) {
      const { item, searchText } = indexedItems[i];
      if (filter === 'pinned' && !item.pinned) continue;
      if (filter === 'text' && item.sourceType !== 'text') continue;
      if (filter === 'url' && item.sourceType !== 'url') continue;
      if (filter === 'ocr' && item.sourceType !== 'ocr') continue;
      if (filter === 'doc' && item.sourceType !== 'doc') continue;
      if (q && !searchText.includes(q)) continue;
      out.push(item);
    }
    return out;
  }, [indexedItems, deferredQuery, filter]);

  const filters = useMemo<Array<{ id: LibraryFilter; label: string }>>(
    () => [
      { id: 'all', label: `All (${items.length})` },
      { id: 'pinned', label: '★ Pinned' },
      { id: 'text', label: 'Text' },
      { id: 'url', label: 'Article' },
      { id: 'ocr', label: 'OCR' },
      { id: 'doc', label: 'Docs' },
    ],
    [items.length]
  );

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<SavedTextSummaryItem>) =>
      viewMode === 'grid' ? (
        <SummaryGridCard
          item={item}
          colors={colors}
          isDark={isDark}
          onSelect={setSelectedItem}
          onTogglePin={handleTogglePin}
        />
      ) : (
        <SummaryListCard
          item={item}
          colors={colors}
          isDark={isDark}
          onSelect={setSelectedItem}
          onTogglePin={handleTogglePin}
        />
      ),
    [viewMode, colors, isDark, handleTogglePin]
  );

  const totalMinutesSaved = useMemo(
    () => items.reduce((sum, it) => sum + estimateMinutesSaved(it.wordCount), 0),
    [items]
  );

  const emptyComponent = useMemo(
    () =>
      items.length === 0 ? (
        <View style={styles.vaultEmptyWrap}>
          {/* Layered Card-Stack Visual (pure RN views) */}
          <View style={styles.stackPreviewWrap}>
            <View
              style={[
                styles.stackBackCardLeft,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            />
            <View
              style={[
                styles.stackBackCardRight,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            />
            <View
              style={[
                styles.stackFrontCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}>
              <View style={styles.stackFrontTop}>
                <View style={[styles.styleBadge, { backgroundColor: accentSoft }]}>
                  <Text style={[styles.styleBadgeText, { color: accent }]}>TL;DR</Text>
                </View>
                <Text style={[styles.pinGlyph, { color: '#F59E0B' }]}>★</Text>
              </View>
              <View style={styles.stackLines}>
                <View style={[styles.stackLineLong, { backgroundColor: colors.surfaceSubtle }]} />
                <View style={[styles.stackLineShort, { backgroundColor: colors.surfaceSubtle }]} />
              </View>
            </View>
          </View>

          <View style={styles.vaultTextBlock}>
            <Text style={[styles.vaultTitle, { color: colors.textPrimary }]}>
              Start Your Time-Saving Vault
            </Text>
            <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
              Every digest you create is neatly saved here — pin favorites, search instantly, and switch List or Grid.
            </Text>
          </View>

          <TouchableOpacity
            testID="create-first-digest-btn"
            activeOpacity={0.86}
            onPress={() => navigation.navigate('EntryHub', { openDigest: true })}
            style={[styles.vaultCtaBtn, { backgroundColor: colors.primary, shadowColor: colors.primary }]}>
            <Text style={styles.vaultCtaText}>Create First Digest →</Text>
          </TouchableOpacity>
          <Text style={[styles.vaultFootnote, { color: colors.textMuted }]}>
            Saved on device · Instant offline reading
          </Text>
        </View>
      ) : (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}>
          <Text style={styles.emptyEmoji}>✦</Text>
          <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
            No matching summaries
          </Text>
          <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
            Try clearing your search or switching to another filter.
          </Text>
        </View>
      ),
    [colors, accent, accentSoft, items.length, navigation]
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="light-content" />

      {/* Seamless Status-Bar-Merged Gradient Header (matches HomeHeader) */}
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + 8,
            backgroundColor: colors.sectionDark || colors.primary,
          },
        ]}>
        {accentTheme.assets.header && (
          <Image
            source={accentTheme.assets.header}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
          />
        )}
        <TouchableOpacity
          testID="saved-screen-back-btn"
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={styles.headerBackPill}>
          <Text style={styles.headerBackText}>← Back</Text>
        </TouchableOpacity>

        <Text style={styles.headerTitle}>Saved Summaries</Text>

        <View style={styles.viewToggle}>
          <TouchableOpacity
            testID="saved-view-list-btn"
            accessibilityRole="button"
            accessibilityLabel="List view"
            onPress={() => handleChangeViewMode('list')}
            style={[
              styles.viewToggleBtn,
              viewMode === 'list' && styles.viewToggleBtnActive,
            ]}>
            <Text
              style={[
                styles.viewToggleIcon,
                { color: viewMode === 'list' ? colors.primary : 'rgba(255,255,255,0.85)' },
              ]}>
              ☰
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="saved-view-grid-btn"
            accessibilityRole="button"
            accessibilityLabel="Grid view"
            onPress={() => handleChangeViewMode('grid')}
            style={[
              styles.viewToggleBtn,
              viewMode === 'grid' && styles.viewToggleBtnActive,
            ]}>
            <Text
              style={[
                styles.viewToggleIcon,
                { color: viewMode === 'grid' ? colors.primary : 'rgba(255,255,255,0.85)' },
              ]}>
              ⊞
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Search & Filters */}
      {items.length > 0 && (
        <View style={styles.controlsWrap}>
          {/* Momentum Reward Banner */}
          <View style={[styles.rewardBanner, { backgroundColor: colors.primary }]}>
            <View pointerEvents="none" style={styles.rewardOrb} />
            <View>
              <Text style={styles.rewardEyebrow}>TIME RECLAIMED</Text>
              <Text style={styles.rewardTitle}>
                ~{totalMinutesSaved} minute{totalMinutesSaved === 1 ? '' : 's'} saved
              </Text>
            </View>
            <View style={styles.rewardRight}>
              <Text style={styles.rewardCount}>{items.length}</Text>
              <Text style={styles.rewardCountLabel}>
                digest{items.length === 1 ? '' : 's'}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.searchWrap,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}>
            <Text style={[styles.searchIcon, { color: colors.textMuted }]}>⌕</Text>
            <TextInput
              style={[styles.searchInput, { color: colors.textPrimary }]}
              value={query}
              onChangeText={setQuery}
              placeholder="Search saved titles or notes…"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {query.length > 0 && (
              <TouchableOpacity
                onPress={() => setQuery('')}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Text style={[styles.clearText, { color: colors.textMuted }]}>✕</Text>
              </TouchableOpacity>
            )}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}>
            {filters.map((f) => {
              const active = filter === f.id;
              return (
                <TouchableOpacity
                  key={f.id}
                  activeOpacity={0.8}
                  onPress={() => setFilter(f.id)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active ? accentSoft : colors.card,
                      borderColor: active ? accent : colors.border,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.filterChipText,
                      { color: active ? accent : colors.textSecondary },
                    ]}>
                    {f.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* Virtualized List / 2-Column Grid */}
      <FlatList
        key={viewMode}
        data={filteredItems}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        numColumns={viewMode === 'grid' ? 2 : 1}
        columnWrapperStyle={viewMode === 'grid' ? styles.gridRow : undefined}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={emptyComponent}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 24) },
        ]}
        showsVerticalScrollIndicator={false}
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={5}
        removeClippedSubviews
      />

      {/* Detail Reader for selected saved summary */}
      <TextSummaryModal
        visible={Boolean(selectedItem)}
        result={selectedItem}
        activeStyle={selectedItem?.style || 'tldr'}
        loadingStyle={false}
        allowRestyle={false}
        savedBadge
        isPinned={Boolean(selectedItem?.pinned)}
        onTogglePin={selectedItem ? () => handleTogglePin(selectedItem.id) : undefined}
        onDelete={selectedItem ? () => handleDelete(selectedItem.id) : undefined}
        onChangeStyle={() => {}}
        onClose={() => setSelectedItem(null)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    overflow: 'hidden',
    position: 'relative',
    gap: 8,
    shadowColor: '#4338CA',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.24,
    shadowRadius: 12,
    elevation: 6,
  },
  headerBackPill: {
    paddingHorizontal: 12,
    paddingVertical: 6.5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.30)',
    zIndex: 1,
  },
  headerBackText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  headerTitle: {
    fontFamily: FontFamily.extraBold,
    fontSize: 16,
    color: '#FFFFFF',
    letterSpacing: -0.2,
    zIndex: 1,
  },
  viewToggle: {
    flexDirection: 'row',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.30)',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    padding: 2,
    gap: 2,
    zIndex: 1,
  },
  viewToggleBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewToggleBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  viewToggleIcon: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    lineHeight: 16,
  },
  controlsWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
    gap: 10,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 13,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 40,
    gap: 8,
  },
  searchIcon: {
    fontSize: 16,
    lineHeight: 18,
  },
  searchInput: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 13,
    padding: 0,
  },
  clearText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 7,
    paddingRight: 16,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterChipText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
  },
  scrollContent: {
    padding: 16,
    paddingTop: 10,
  },
  gridRow: {
    justifyContent: 'space-between',
    gap: 10,
  },
  separator: {
    height: 10,
  },
  emptyCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 28,
    alignItems: 'center',
    gap: 8,
    marginTop: 16,
  },
  emptyEmoji: {
    fontSize: 24,
    color: '#0284C7',
  },
  emptyTitle: {
    fontFamily: FontFamily.extraBold,
    fontSize: 15,
  },
  emptySub: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  gridCard: {
    width: '48.5%',
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    justifyContent: 'space-between',
    minHeight: 162,
    gap: 8,
  },
  gridTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  styleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  styleBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
  },
  pinGlyph: {
    fontSize: 15,
    lineHeight: 16,
  },
  gridTitle: {
    fontFamily: FontFamily.extraBold,
    fontSize: 13,
    lineHeight: 18,
  },
  gridPreview: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    lineHeight: 16,
    flex: 1,
  },
  gridFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 7,
  },
  listCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  listIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listIconText: {
    fontFamily: FontFamily.extraBold,
    fontSize: 15,
  },
  listBody: {
    flex: 1,
    gap: 4,
  },
  listTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  listTitle: {
    flex: 1,
    fontFamily: FontFamily.extraBold,
    fontSize: 13.5,
  },
  listPreview: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 17,
  },
  listMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  metaBold: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
  },
  metaSmall: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
  },
  // ── Momentum & Delight: Reward Banner + Empty Vault ──────────────────────
  rewardBanner: {
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    overflow: 'hidden',
    position: 'relative',
  },
  rewardOrb: {
    position: 'absolute',
    right: -30,
    top: -40,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  rewardEyebrow: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    letterSpacing: 0.7,
    color: 'rgba(255, 255, 255, 0.85)',
  },
  rewardTitle: {
    fontFamily: FontFamily.extraBold,
    fontSize: 19,
    color: '#FFFFFF',
    marginTop: 2,
    letterSpacing: -0.3,
  },
  rewardRight: {
    alignItems: 'flex-end',
  },
  rewardCount: {
    fontFamily: FontFamily.extraBold,
    fontSize: 22,
    color: '#FFFFFF',
    lineHeight: 24,
  },
  rewardCountLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.85)',
  },
  vaultEmptyWrap: {
    alignItems: 'center',
    paddingTop: 72,
    paddingHorizontal: 20,
    gap: 18,
  },
  stackPreviewWrap: {
    width: 190,
    height: 116,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stackBackCardLeft: {
    position: 'absolute',
    width: 148,
    height: 82,
    borderRadius: 20,
    borderWidth: 1,
    opacity: 0.55,
    transform: [{ translateX: -18 }, { translateY: 10 }, { rotate: '-7deg' }],
  },
  stackBackCardRight: {
    position: 'absolute',
    width: 148,
    height: 82,
    borderRadius: 20,
    borderWidth: 1,
    opacity: 0.72,
    transform: [{ translateX: 18 }, { translateY: 5 }, { rotate: '7deg' }],
  },
  stackFrontCard: {
    width: 162,
    height: 94,
    borderRadius: 22,
    borderWidth: 1,
    padding: 13,
    justifyContent: 'space-between',
    shadowColor: '#6C47FF',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 5,
  },
  stackFrontTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stackLines: {
    gap: 6,
  },
  stackLineLong: {
    height: 8,
    width: '82%',
    borderRadius: 4,
  },
  stackLineShort: {
    height: 8,
    width: '56%',
    borderRadius: 4,
  },
  vaultTextBlock: {
    alignItems: 'center',
    gap: 6,
    maxWidth: 280,
  },
  vaultTitle: {
    fontFamily: FontFamily.extraBold,
    fontSize: 20,
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  vaultCtaBtn: {
    height: 48,
    paddingHorizontal: 26,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 14,
    elevation: 4,
  },
  vaultCtaText: {
    fontFamily: FontFamily.extraBold,
    fontSize: 14.5,
    color: '#FFFFFF',
  },
  vaultFootnote: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    marginTop: -6,
  },
});
