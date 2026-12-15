import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { FilterChips, type FilterOption } from '../components/FilterChips';
import { FolderCard } from '../components/FolderCard';
import { NoticeCard } from '../components/NoticeCard';
import { useI18n } from '../i18n/I18nProvider';
import type { RootStackParamList } from '../navigation/types';
import {
  loadLibrary,
  searchLibrary,
  UNCATEGORISED_ID,
  type Folder,
  type LibrarySnapshot,
  type MediaFilter,
} from '../services/library';
import { formatDuration, type MediaItem } from '../services/mediaLibrary';
import { authenticate, lockStatus } from '../services/biometric';
import { MIN_TOUCH, colors, fontSize, radius, spacing } from '../theme';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const EMPTY_SNAPSHOT: LibrarySnapshot = {
  folders: [],
  recent: [],
  videoCount: 0,
  photoCount: 0,
};

export function LibraryScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();

  const [filter, setFilter] = useState<MediaFilter>('all');
  const [snapshot, setSnapshot] = useState<LibrarySnapshot>(EMPTY_SNAPSHOT);
  /**
   * Whether the read itself failed, which is not the same as the library being
   * empty. Before the storage layer existed these were one state, because
   * loadLibrary could only ever return nothing; now a database that will not
   * open would otherwise be reported to the user as "no folders yet".
   */
  const [failed, setFailed] = useState(false);

  /**
   * Why a locked folder did not open, and the folder itself when the way
   * forward is to open it without a check.
   */
  const [lockNotice, setLockNotice] = useState<{
    body: string;
    open?: Folder;
  } | null>(null);

  /**
   * Re-read whenever the screen comes back into focus, not just when the
   * filter changes. The new-folder sheet writes to the database and then
   * simply closes, so without this the grid would still be showing what it
   * read before the sheet opened. Returning from the folder screen after a
   * rename or a delete is the same case.
   */
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      loadLibrary(filter)
        .then(next => {
          if (!cancelled) {
            setSnapshot(next);
            setFailed(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSnapshot(EMPTY_SNAPSHOT);
            setFailed(true);
          }
        });
      return () => {
        cancelled = true;
      };
    }, [filter]),
  );

  const filterOptions: readonly FilterOption[] = useMemo(
    () => [
      { value: 'all', label: t('library.filterAll') },
      { value: 'video', label: t('library.filterVideo') },
      { value: 'photo', label: t('library.filterPhoto') },
    ],
    [t],
  );

  /**
   * Uncategorised has no stored name: it is the absence of a folder, so the
   * label is the interface's to supply, not the storage layer's.
   */
  const [searching, setSearching] = useState(false);
  const [term, setTerm] = useState('');
  const [results, setResults] = useState<readonly MediaItem[]>([]);

  /**
   * Run the search a moment after typing stops.
   *
   * Each keystroke would otherwise start a query, and the answers can come
   * back out of order -- a slower one for "ab" landing after the one for
   * "abc" and replacing it. The timer collapses a burst of typing into one
   * query, and the cancelled flag drops the answer to a query whose term is
   * no longer what is in the field.
   */
  useEffect(() => {
    if (!searching) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      searchLibrary(term)
        .then(found => {
          if (!cancelled) setResults(found);
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [term, searching]);

  /**
   * Open an item found outside a folder.
   *
   * Both screens want the folder it lives in, so they can page through its
   * neighbours. An item in no folder uses the Uncategorised id, which is what
   * every other screen treats as that bucket.
   */
  const openItem = useCallback(
    (item: MediaItem) => {
      const folderId = item.folderId ?? UNCATEGORISED_ID;
      if (item.type === 'video') {
        navigation.navigate('Player', {
          uri: item.uri,
          assetId: item.assetId,
          folderId,
          title: item.filename,
        });
      } else if (item.assetId !== undefined) {
        navigation.navigate('Photo', { assetId: item.assetId, folderId });
      }
    },
    [navigation],
  );

  const closeSearch = useCallback(() => {
    setSearching(false);
    setTerm('');
    setResults([]);
  }, []);

  const folderName = useCallback(
    (folder: Folder) =>
      folder.id === UNCATEGORISED_ID ? t('library.uncategorised') : folder.name,
    [t],
  );

  const enter = useCallback(
    (folder: Folder) => {
      setLockNotice(null);
      navigation.navigate('Folder', {
        folderId: folder.id,
        name: folderName(folder),
        locked: folder.locked,
      });
    },
    [navigation, folderName],
  );

  /**
   * A locked folder is checked here, where the user already is.
   *
   * It used to push a screen that ran the check and then replaced itself
   * with the folder. That screen was on display for a moment after the
   * phone's credential screen came down and before the folder was ready --
   * a page about not being let in, flashing up right after being let in.
   * There is no such page now: the prompt opens over the library, and
   * nothing is navigated to until it says yes.
   */
  const openFolder = useCallback(
    async (folder: Folder) => {
      if (!folder.locked) {
        enter(folder);
        return;
      }

      setLockNotice(null);

      if ((await lockStatus()) !== 'ok') {
        // Nothing left to check against -- the screen lock was taken off
        // after this folder was locked. Refusing would shut the folder for
        // good, since the way to remove its lock is inside it.
        setLockNotice({ body: t('library.lockUncheckable'), open: folder });
        return;
      }

      const outcome = await authenticate(
        t('unlock.promptTitle'),
        t('unlock.promptSubtitle', { name: folderName(folder) }),
        t('common.cancel'),
      );

      if (outcome === 'ok') {
        enter(folder);
        return;
      }

      setLockNotice({
        body:
          outcome === 'refused'
            ? t('unlock.refused')
            : outcome === 'lockout'
              ? t('unlock.lockout')
              : // The system withdraws the prompt whenever the app stops. It
                // is no verdict on the user, so it does not say the check
                // failed -- but it does say something, or a tap that led
                // nowhere would look like the folder was broken.
                outcome === 'interrupted'
                ? t('unlock.interrupted')
                : t('unlock.failedCode', { code: String(outcome.failed) }),
      });
    },
    [enter, folderName, t],
  );

  const header = (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <View style={styles.titleBlock}>
          <Text style={styles.heading}>{t('library.heading')}</Text>
          <Text style={styles.stats}>
            {t('library.stats', {
              videos: String(snapshot.videoCount),
              photos: String(snapshot.photoCount),
            })}
          </Text>
        </View>

        <Pressable
          onPress={searching ? closeSearch : () => setSearching(true)}
          accessibilityRole="button"
          accessibilityLabel={
            searching ? t('library.searchClose') : t('library.search')
          }
          style={({ pressed }) => [styles.searchButton, pressed && styles.pressed]}>
          {searching ? (
            <Text style={styles.searchClose}>{'\u00d7'}</Text>
          ) : (
            <>
              <View style={styles.searchGlass} />
              <View style={styles.searchHandle} />
            </>
          )}
        </Pressable>
      </View>

      {searching ? (
        <TextInput
          value={term}
          onChangeText={setTerm}
          placeholder={t('library.searchPlaceholder')}
          placeholderTextColor={colors.textSecondary}
          style={styles.searchField}
          autoFocus
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
      ) : null}

      {lockNotice !== null ? (
        <NoticeCard
          tone="warning"
          title={t('library.lockedTitle')}
          body={lockNotice.body}
          actions={
            lockNotice.open === undefined
              ? undefined
              : [
                  {
                    label: t('unlock.openAnyway'),
                    tone: 'accent',
                    onPress: () => {
                      if (lockNotice.open !== undefined) enter(lockNotice.open);
                    },
                  },
                ]
          }
        />
      ) : null}

      <View style={styles.chips}>
        <FilterChips options={filterOptions} value={filter} onChange={setFilter} />
      </View>

      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>{t('library.foldersSection')}</Text>
        <Pressable
          onPress={() => navigation.navigate('NewFolder')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.textButton, pressed && styles.pressed]}>
          <Text style={styles.textButtonLabel}>+ {t('library.newFolderAction')}</Text>
        </Pressable>
      </View>
    </View>
  );

  /**
   * One tile, for the recent row and for search results alike.
   *
   * A video is not its own picture -- an Image cannot read a frame out of an
   * mp4 -- so the thumbnail is used wherever there is one. Using the file
   * itself is why videos in this row were blank.
   */
  const renderTile = useCallback(
    (item: MediaItem) => (
      <Pressable
        key={item.uri}
        onPress={() => openItem(item)}
        accessibilityRole="button"
        accessibilityLabel={item.filename}
        style={({ pressed }) => [styles.recentItem, pressed && styles.pressed]}>
        <Image
          source={{ uri: item.thumbUri ?? item.uri }}
          style={styles.recentImage}
          resizeMode="cover"
        />
        {item.type === 'video' && item.durationMs !== undefined ? (
          <View style={styles.recentBadge}>
            <Text style={styles.recentBadgeText}>
              {formatDuration(item.durationMs)}
            </Text>
          </View>
        ) : null}
      </Pressable>
    ),
    [openItem],
  );

  // Results are laid out by hand rather than in a list of their own: a
  // vertical list inside this vertical list would take the scrolling away
  // from it, and there are at most sixty of them.
  const footer = searching ? (
    <View style={styles.recentSection}>
      <Text style={styles.sectionTitle}>{t('library.resultsSection')}</Text>
      {results.length > 0 ? (
        <View style={styles.resultsWrap}>{results.map(renderTile)}</View>
      ) : (
        <Text style={styles.muted}>
          {term.trim().length === 0
            ? t('library.searchPlaceholder')
            : t('library.noResults')}
        </Text>
      )}
    </View>
  ) : (
    <View style={styles.recentSection}>
      <Text style={styles.sectionTitle}>{t('library.recentSection')}</Text>
      {snapshot.recent.length > 0 ? (
        <FlatList
          horizontal
          data={snapshot.recent as MediaItem[]}
          keyExtractor={item => item.uri}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.recentRow}
          renderItem={({ item }) => renderTile(item)}
        />
      ) : (
        <Text style={styles.muted}>{t('library.noRecent')}</Text>
      )}
    </View>
  );

  // While searching, the grid narrows to folders whose name matches too, so
  // one field answers both "where is that file" and "where is that folder".
  const needle = term.trim().toLowerCase();
  const visibleFolders =
    searching && needle.length > 0
      ? snapshot.folders.filter(folder =>
          folderName(folder).toLowerCase().includes(needle),
        )
      : snapshot.folders;

  return (
    <FlatList
      data={visibleFolders as Folder[]}
      keyExtractor={folder => folder.id}
      numColumns={2}
      ListHeaderComponent={header}
      ListFooterComponent={footer}
      ListEmptyComponent={
        failed ? (
          <NoticeCard
            tone="warning"
            title={t('library.errorTitle')}
            body={t('library.errorBody')}
          />
        ) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>{t('library.noFolders')}</Text>
            <Text style={styles.muted}>{t('library.noFoldersBody')}</Text>
          </View>
        )
      }
      columnWrapperStyle={styles.folderRow}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + spacing.xl },
      ]}
      showsVerticalScrollIndicator={false}
      renderItem={({ item }) => (
        <FolderCard
          folder={{ ...item, name: folderName(item) }}
          countLabel={t('library.folderCount', { count: String(item.itemCount) })}
          lockedLabel={t('library.lockedFolder')}
          onPress={() => {
            openFolder(item).catch(() => setLockNotice(null));
          }}
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.lg + 4,
    gap: spacing.md,
  },
  header: {
    paddingTop: spacing.lg,
    gap: spacing.lg,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  titleBlock: {
    flex: 1,
  },
  heading: {
    color: colors.textPrimary,
    fontSize: fontSize.display,
    lineHeight: 34,
    fontWeight: '700',
  },
  stats: {
    marginTop: 4,
    color: colors.textSecondary,
    fontSize: fontSize.label,
  },
  searchButton: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderRadius: MIN_TOUCH / 2,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchGlass: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.8,
    borderColor: colors.textPrimary,
    marginTop: -2,
    marginLeft: -2,
  },
  searchHandle: {
    position: 'absolute',
    width: 6,
    height: 1.8,
    backgroundColor: colors.textPrimary,
    transform: [{ rotate: '45deg' }],
    right: 12,
    bottom: 13,
  },
  chips: {
    marginHorizontal: -(spacing.lg + 4),
    paddingLeft: spacing.lg + 4,
  },
  sectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    color: colors.textPrimary,
    fontSize: fontSize.heading,
    fontWeight: '600',
  },
  textButton: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingLeft: spacing.md,
  },
  textButtonLabel: {
    color: colors.accent,
    fontSize: fontSize.chip,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.7,
  },
  folderRow: {
    gap: spacing.md,
  },
  emptyCard: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: fontSize.body,
    fontWeight: '600',
  },
  muted: {
    color: colors.textSecondary,
    fontSize: fontSize.label,
    lineHeight: 20,
  },
  recentSection: {
    marginTop: spacing.lg,
    gap: 10,
  },
  recentRow: {
    gap: 10,
  },
  resultsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  searchField: {
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    height: MIN_TOUCH,
    borderRadius: radius.button,
    backgroundColor: colors.card,
    color: colors.textPrimary,
    fontSize: fontSize.body,
  },
  searchClose: {
    color: colors.textPrimary,
    fontSize: 24,
    lineHeight: 26,
  },
  recentItem: {
    width: 108,
    height: 80,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: colors.card,
  },
  recentImage: {
    width: '100%',
    height: '100%',
  },
  recentBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  recentBadgeText: {
    color: colors.textPrimary,
    fontSize: fontSize.caption,
    fontVariant: ['tabular-nums'],
  },
});
