import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ActionSheet, type SheetAction } from '../components/ActionSheet';
import { FilterChips, type FilterOption } from '../components/FilterChips';
import { FolderCard, folderCountLabel } from '../components/FolderCard';
import { useFolderUnlock } from '../hooks/useFolderUnlock';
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
import {
  deleteFolder,
  renameFolder,
  setFolderPinned,
} from '../db';
import { MIN_TOUCH, colors, fontSize, radius, spacing } from '../theme';

/** Matches the limit the folder's own screen puts on a name. */
const MAX_NAME_LENGTH = 60;

type Nav = NativeStackNavigationProp<RootStackParamList>;

const EMPTY_SNAPSHOT: LibrarySnapshot = {
  folders: [],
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
   * The folder whose menu is open, and the one being renamed.
   *
   * Renaming, pinning, the cover and deleting all used to mean opening the
   * folder, doing the one thing and coming back out. For four actions that
   * say nothing about what is inside, that walk was the whole cost of them.
   */
  const [menuFor, setMenuFor] = useState<Folder | null>(null);
  const [renaming, setRenaming] = useState<Folder | null>(null);
  const [draftName, setDraftName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<Folder | null>(null);
  const [actionFailed, setActionFailed] = useState<string | null>(null);

  /**
   * Folders picked by holding one down, for moving several at once.
   *
   * An empty set is not the same as not picking: once a long press has
   * started it, unticking the last one leaves the mode on, so the next tap
   * picks rather than opening a folder the user only meant to tick.
   */
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());

  const stopPicking = useCallback(() => {
    setPicking(false);
    setPicked(new Set());
  }, []);

  const togglePicked = useCallback((id: string) => {
    setPicked(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);


  /**
   * Re-read whenever the screen comes back into focus, not just when the
   * filter changes. The new-folder sheet writes to the database and then
   * simply closes, so without this the grid would still be showing what it
   * read before the sheet opened. Returning from the folder screen after a
   * rename or a delete is the same case.
   */
  /**
   * Read the library again. Returned rather than fired and forgotten, so
   * the menu actions can wait for it before saying they are done.
   */
  const reload = useCallback(
    () =>
      loadLibrary(filter)
        .then(next => {
          setSnapshot(next);
          setFailed(false);
        })
        .catch(() => {
          setSnapshot(EMPTY_SNAPSHOT);
          setFailed(true);
        }),
    [filter],
  );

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
        // Leaving ends a selection. Coming back to a screen still holding
        // ticks from before -- after the move that emptied them, say --
        // would be a state the user had already finished with.
        setPicking(false);
        setPicked(new Set());
      };
    }, [filter]),
  );

  const onRename = useCallback(() => {
    const folder = renaming;
    const name = draftName.trim();
    if (folder === null || name.length === 0) return;
    setRenaming(null);
    renameFolder(folder.id, name)
      .then(reload)
      .catch(() => setActionFailed(t('folder.renameFailed')));
  }, [renaming, draftName, reload, t]);

  const onDelete = useCallback(() => {
    const folder = confirmDelete;
    if (folder === null) return;
    setConfirmDelete(null);
    deleteFolder(folder.id)
      .then(reload)
      .catch(() => setActionFailed(t('folder.deleteFolderFailed')));
  }, [confirmDelete, reload, t]);

  const menuActions: readonly SheetAction[] = useMemo(() => {
    const folder = menuFor;
    if (folder === null) return [];
    return [
      {
        label: t('folder.rename'),
        onPress: () => {
          setMenuFor(null);
          setDraftName(folder.name);
          setRenaming(folder);
        },
      },
      {
        label: folder.pinned ? t('folder.unpin') : t('folder.pin'),
        onPress: () => {
          setMenuFor(null);
          setFolderPinned(folder.id, !folder.pinned)
            .then(reload)
            .catch(() => setActionFailed(t('folder.pinFailed')));
        },
      },
      {
        // The cover is picked from what is inside, so this one does open
        // the folder -- but straight into choosing, rather than leaving the
        // user to find the menu again once they are in there.
        label: t('folder.chooseCover'),
        onPress: () => {
          setMenuFor(null);
          navigation.navigate('Folder', {
            folderId: folder.id,
            name: folder.name,
            locked: folder.locked,
            chooseCover: true,
          });
        },
      },
      {
        label: t('folder.deleteFolder'),
        tone: 'danger',
        onPress: () => {
          setMenuFor(null);
          setConfirmDelete(folder);
        },
      },
    ];
  }, [menuFor, reload, navigation, t]);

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
      navigation.navigate('Folder', {
        folderId: folder.id,
        name: folderName(folder),
        locked: folder.locked,
      });
    },
    [navigation, folderName],
  );

  const {
    open: openFolder,
    notice: lockNotice,
    clearNotice,
  } = useFolderUnlock(enter, folderName);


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

      {/*
        A menu action that did not take. Said here rather than in a dialog
        that has already closed: the card the action was about is on this
        screen, and the user is looking at it wondering why it is unchanged.
      */}
      {actionFailed !== null ? (
        <NoticeCard
          tone="warning"
          title={t('library.actionFailed')}
          body={actionFailed}
          actions={[
            {
              label: t('common.done'),
              onPress: () => setActionFailed(null),
            },
          ]}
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
                      const folder = lockNotice.open;
                      clearNotice();
                      if (folder !== undefined) enter(folder);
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
   * One search result.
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
        style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
        <Image
          source={{ uri: item.thumbUri ?? item.uri }}
          style={styles.tileImage}
          resizeMode="cover"
        />
        {item.type === 'video' && item.durationMs !== undefined ? (
          <View style={styles.tileBadge}>
            <Text style={styles.tileBadgeText}>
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
    <View style={styles.resultsSection}>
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
  ) : undefined;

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
    <View style={styles.root}>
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
      renderItem={({ item }) => {
        // Uncategorised is the absence of a folder, so there is no row to
        // rename, pin, delete or move. It gets no menu and no tick.
        const real = item.id !== UNCATEGORISED_ID;
        return (
          <FolderCard
            folder={{ ...item, name: folderName(item) }}
            countLabel={folderCountLabel(item, t)}
            lockedLabel={t('library.lockedFolder')}
            pinnedLabel={t('library.pinnedFolder')}
            menuLabel={t('library.folderMenu')}
            selecting={picking && real}
            selected={picked.has(item.id)}
            onPress={() => {
              if (picking) {
                if (real) togglePicked(item.id);
                return;
              }
              openFolder(item).catch(() => clearNotice());
            }}
            onLongPress={
              real
                ? () => {
                    setPicking(true);
                    togglePicked(item.id);
                  }
                : undefined
            }
            onMenu={
              real
                ? () => {
                    setActionFailed(null);
                    setMenuFor(item);
                  }
                : undefined
            }
          />
        );
      }}
    />

    {/*
      The bar that a selection puts up. Moving is the only thing it offers:
      everything else on the menu is about one folder and reads wrongly in
      the plural, where moving several at once is the whole point of
      picking them.
    */}
    {picking ? (
      <View
        style={[styles.pickBar, { paddingBottom: insets.bottom + spacing.sm }]}>
        <Text style={styles.pickCount}>
          {t('library.pickedCount', { count: String(picked.size) })}
        </Text>
        <Pressable
          onPress={stopPicking}
          accessibilityRole="button"
          style={styles.pickButton}>
          <Text style={styles.pickCancel}>{t('common.cancel')}</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            navigation.navigate('MoveTo', {
              assetIds: [],
              fromFolderId: UNCATEGORISED_ID,
              moveFolderIds: [...picked],
            });
          }}
          disabled={picked.size === 0}
          accessibilityRole="button"
          style={[
            styles.pickButton,
            styles.pickPrimary,
            picked.size === 0 && styles.pickDisabled,
          ]}>
          <Text style={styles.pickMove}>{t('library.moveFolders')}</Text>
        </Pressable>
      </View>
    ) : null}

    <ActionSheet
      visible={menuFor !== null}
      title={menuFor === null ? '' : folderName(menuFor)}
      actions={menuActions}
      onClose={() => setMenuFor(null)}
    />

    <ActionSheet
      visible={confirmDelete !== null}
      title={
        confirmDelete === null
          ? ''
          : t('folder.deleteFolderTitle', { name: folderName(confirmDelete) })
      }
      body={t('folder.deleteFolderBody')}
      actions={[
        {
          label: t('folder.deleteFolderConfirm'),
          tone: 'danger',
          onPress: onDelete,
        },
      ]}
      onClose={() => setConfirmDelete(null)}
    />

    <Modal
      visible={renaming !== null}
      animationType="fade"
      transparent
      onRequestClose={() => setRenaming(null)}>
      <Pressable
        style={styles.dialogScrim}
        onPress={() => setRenaming(null)}
        accessibilityRole="button"
        accessibilityLabel={t('common.cancel')}>
        {/* Taps inside the dialog stop here instead of closing it. */}
        <Pressable style={styles.dialog} onPress={() => {}}>
          <Text style={styles.dialogTitle}>{t('folder.rename')}</Text>
          <TextInput
            value={draftName}
            onChangeText={setDraftName}
            style={styles.dialogInput}
            maxLength={MAX_NAME_LENGTH}
            autoFocus
            selectTextOnFocus
            returnKeyType="done"
            onSubmitEditing={onRename}
            accessibilityLabel={t('folder.rename')}
          />
          <Pressable
            onPress={onRename}
            disabled={draftName.trim().length === 0}
            style={[
              styles.dialogAction,
              draftName.trim().length === 0 && styles.pickDisabled,
            ]}
            accessibilityRole="button">
            <Text style={styles.dialogActionLabel}>
              {t('folder.renameConfirm')}
            </Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  pickBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    backgroundColor: colors.surfaceRaised,
    borderTopWidth: 1,
    borderTopColor: '#1E2229',
  },
  pickCount: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: fontSize.body,
  },
  pickButton: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
  },
  pickPrimary: {
    backgroundColor: colors.accent,
  },
  pickDisabled: {
    opacity: 0.4,
  },
  pickCancel: {
    color: colors.textSecondary,
    fontSize: fontSize.body,
  },
  pickMove: {
    color: '#FFFFFF',
    fontSize: fontSize.body,
    fontWeight: '600',
  },
  dialogScrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  dialog: {
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.md,
  },
  dialogTitle: {
    color: colors.textPrimary,
    fontSize: fontSize.title,
    fontWeight: '700',
  },
  dialogInput: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    backgroundColor: colors.card,
    color: colors.textPrimary,
    fontSize: fontSize.body,
  },
  dialogAction: {
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.button,
    backgroundColor: colors.accent,
  },
  dialogActionLabel: {
    color: '#FFFFFF',
    fontSize: fontSize.body,
    fontWeight: '600',
  },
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
  resultsSection: {
    marginTop: spacing.lg,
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
  tile: {
    width: 108,
    height: 80,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: colors.card,
  },
  tileImage: {
    width: '100%',
    height: '100%',
  },
  tileBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  tileBadgeText: {
    color: colors.textPrimary,
    fontSize: fontSize.caption,
    fontVariant: ['tabular-nums'],
  },
});
