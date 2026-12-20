import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { pickFile } from '@dr.pogodin/react-native-fs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { NoticeCard } from '../components/NoticeCard';
import { ThumbnailGrid } from '../components/ThumbnailGrid';
import { useI18n } from '../i18n/I18nProvider';
import { listFolderTree, type FolderPath } from '../db';
import { loadMedia, type MediaItem } from '../services/mediaLibrary';
import type { RootStackParamList } from '../navigation/types';
import {
  checkMediaAccess,
  openAppSettings,
  requestMediaAccess,
  type MediaAccess,
} from '../services/mediaPermissions';
import { MIN_TOUCH, colors, fontSize, radius, spacing } from '../theme';

type Status = 'checking' | 'loading' | 'ready' | 'error';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** How many items one page asks for. The first screenful plus some headroom. */
const PAGE_SIZE = 60;

/**
 * Fire an async action without waiting for it.
 * None of these (checking permission, opening settings) should take the UI
 * down when they fail, so the rejection is swallowed.
 */
function fireAndForget(run: () => Promise<unknown>): void {
  run().catch(() => {});
}

/**
 * 5 Pick from the gallery.
 *
 * Multi-select, a destination folder, and the switch that decides whether the
 * originals are deleted afterwards. The switch starts on, as the design has
 * it: nothing can vanish without the system's own confirmation dialog, which
 * Android shows for every delete request and which this app cannot skip, so
 * the destructive step is already gated by something stronger than a default.
 */
/**
 * What the file picker will let through.
 *
 * The first two are what a zip is. The third is what a file manager that
 * cannot tell reports instead, and is deliberately wider than the share
 * filters in the manifest -- see openArchive for why that is safe here.
 */
const PICKABLE_ARCHIVES = [
  'application/zip',
  'application/x-zip-compressed',
  'application/octet-stream',
];

export function PickerScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const { t } = useI18n();

  const [access, setAccess] = useState<MediaAccess>('denied');
  const [status, setStatus] = useState<Status>('checking');
  const [items, setItems] = useState<readonly MediaItem[]>([]);
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  /**
   * The picked uris, in the order they were picked. An array rather than a
   * set, because the design numbers each badge with its position.
   */
  const [selected, setSelected] = useState<readonly string[]>([]);

  const [folders, setFolders] = useState<readonly FolderPath[]>([]);
  // Listed by path, not by name: now that a folder can sit inside another,
  // two of them called "Season 1" are the same word twice.
  const [destination, setDestination] = useState<FolderPath | null>(null);
  const [choosingFolder, setChoosingFolder] = useState(false);
  const [deleteOriginals, setDeleteOriginals] = useState(true);

  /**
   * onEndReached fires several times for one flick, and state updates do not
   * land in time to stop the repeats. A ref does, so only one page is ever in
   * flight.
   */
  const loadingMoreRef = useRef(false);

  const fetchFirstPage = useCallback(async () => {
    setStatus('loading');
    loadingMoreRef.current = false;
    try {
      const page = await loadMedia({ first: PAGE_SIZE });
      setItems(page.items);
      setCursor(page.endCursor);
      setHasMore(page.hasNextPage);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);

  const loadMore = useCallback(() => {
    if (loadingMoreRef.current) return;
    if (status !== 'ready' || !hasMore || cursor === undefined) return;

    loadingMoreRef.current = true;
    setLoadingMore(true);

    loadMedia({ first: PAGE_SIZE, after: cursor })
      .then(page => {
        setItems(prev => {
          // camera-roll's cursor is an offset into the MediaStore query, so a
          // photo taken mid-scroll shifts every row and can repeat an item.
          // Duplicate uris would collide as FlatList keys, hence the filter.
          const seen = new Set(prev.map(item => item.uri));
          return [...prev, ...page.items.filter(item => !seen.has(item.uri))];
        });
        setCursor(page.endCursor);
        setHasMore(page.hasNextPage);
      })
      .catch(() => {
        // One bad page is not worth emptying the screen over. Stop paging and
        // keep what is already loaded.
        setHasMore(false);
      })
      .finally(() => {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      });
  }, [cursor, hasMore, status]);

  const refresh = useCallback(async () => {
    const level = await checkMediaAccess();
    setAccess(level);
    if (level === 'denied') {
      setStatus('ready');
      setItems([]);
      setCursor(undefined);
      setHasMore(false);
      return;
    }
    await fetchFirstPage();
  }, [fetchFirstPage]);

  useEffect(() => {
    fireAndForget(refresh);
  }, [refresh]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      // Permission can change while the app is in the background, in the
      // system settings the notice sends the user to.
      if (state === 'active') fireAndForget(refresh);
    });
    return () => sub.remove();
  }, [refresh]);

  /**
   * Folders are re-read on focus, so one created in the sheet meanwhile shows
   * up as a destination without the tab having to be left and re-entered.
   * Anything already picked is dropped at the same time: coming back here
   * after an import, the previous selection has been imported already and
   * offering to import it again would be wrong.
   */
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      listFolderTree()
        .then(next => {
          if (!cancelled) setFolders(next);
        })
        .catch(() => {
          if (!cancelled) setFolders([]);
        });
      setSelected([]);
      return () => {
        cancelled = true;
      };
    }, []),
  );

  const onGrant = useCallback(async () => {
    const level = await requestMediaAccess();
    setAccess(level);
    if (level !== 'denied') {
      await fetchFirstPage();
    }
  }, [fetchFirstPage]);

  const selectionMap = useMemo(
    () => new Map(selected.map((uri, index) => [uri, index + 1])),
    [selected],
  );

  const toggleItem = useCallback((item: MediaItem) => {
    setSelected(prev =>
      prev.includes(item.uri)
        ? prev.filter(uri => uri !== item.uri)
        : [...prev, item.uri],
    );
  }, []);

  /**
   * Pick a zip off the phone and hand it to the importer.
   *
   * The other way in is a share from another app, which covers a zip that
   * arrives in a chat or a mail. It does not cover one already sitting in
   * storage: the share filters leave out application/octet-stream, which is
   * what several file managers send, and so those apps do not offer this one
   * at all. Picking is the way round that, and it is also simply where a
   * person would look.
   *
   * octet-stream is accepted here although the share filters refuse it. The
   * objection there was that it would put this app in the share sheet for
   * every file Android cannot identify; nothing of the sort happens when the
   * file is one the user walked to and chose. A wrong pick is read, found to
   * hold no media, and said so.
   *
   * Cancelling resolves with an empty list rather than rejecting, so backing
   * out is not an error and is not reported as one.
   */
  const openArchive = useCallback(async () => {
    try {
      const picked = await pickFile({ mimeTypes: PICKABLE_ARCHIVES });
      const uri = picked[0];
      if (uri === undefined) return;

      navigation.navigate('Importing', {
        items: [],
        archives: [uri],
        // The destination chosen in the bar below applies to a zip as much as
        // to a gallery pick. The zip itself is left where it is: it is not a
        // MediaStore item, so it could not be removed anyway, and nothing
        // about choosing a file says it should be.
        targetFolderId: destination?.id ?? null,
        deleteOriginals: false,
      });
    } catch {
      // The system picker refusing to open is not something this screen can
      // act on, and tapping again is the whole of the remedy.
    }
  }, [destination, navigation]);

  const startImport = useCallback(() => {
    // Map back to the items themselves, in the order they were picked. The
    // importer needs each one's uri, mime type and reported size.
    const byUri = new Map(items.map(item => [item.uri, item]));
    const chosen = selected
      .map(uri => byUri.get(uri))
      .filter((item): item is MediaItem => item !== undefined);
    if (chosen.length === 0) return;

    navigation.navigate('Importing', {
      items: chosen,
      targetFolderId: destination?.id ?? null,
      deleteOriginals,
    });
  }, [items, selected, destination, deleteOriginals, navigation]);

  const header = (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <Text style={styles.heading}>{t('picker.title')}</Text>
        {selected.length > 0 ? (
          <Pressable
            onPress={() => setSelected([])}
            style={styles.clear}
            accessibilityRole="button">
            <Text style={styles.clearLabel}>{t('picker.clear')}</Text>
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.muted}>
        {selected.length > 0
          ? t('picker.selectedCount', { count: String(selected.length) })
          : t('picker.desc')}
      </Text>

      {access === 'denied' ? (
        <NoticeCard
          title={t('picker.permissionTitle')}
          body={t('picker.permissionBody')}
          actions={[
            { label: t('picker.grant'), tone: 'accent', onPress: onGrant },
            {
              label: t('picker.openSettings'),
              onPress: () => fireAndForget(openAppSettings),
            },
          ]}
        />
      ) : null}

      {access === 'partial' ? (
        <NoticeCard
          tone="warning"
          title={t('picker.partialTitle')}
          body={t('picker.partialBody')}
          actions={[
            {
              label: t('picker.changeSelection'),
              tone: 'accent',
              onPress: onGrant,
            },
            {
              label: t('picker.allowAll'),
              onPress: () => fireAndForget(openAppSettings),
            },
          ]}
        />
      ) : null}

      {status === 'error' ? (
        <NoticeCard
          title={t('picker.errorTitle')}
          body={t('picker.deniedBody')}
          actions={[
            {
              label: t('picker.reload'),
              tone: 'accent',
              onPress: () => fireAndForget(refresh),
            },
          ]}
        />
      ) : null}

      <Pressable
        onPress={() => fireAndForget(openArchive)}
        style={({ pressed }) => [styles.archiveRow, pressed && styles.pressed]}
        accessibilityRole="button">
        <View style={styles.archiveText}>
          <Text style={styles.archiveLabel}>{t('picker.fromZip')}</Text>
          <Text style={styles.archiveHint}>{t('picker.fromZipHint')}</Text>
        </View>
        <Text style={styles.archiveChevron}>›</Text>
      </Pressable>

      {access !== 'denied' && status === 'loading' ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.muted}>{t('picker.loading')}</Text>
        </View>
      ) : null}
    </View>
  );

  const footer =
    loadingMore ? (
      <View style={styles.listFooter}>
        <ActivityIndicator color={colors.accent} />
        <Text style={styles.muted}>{t('picker.loadingMore')}</Text>
      </View>
    ) : items.length > 0 && !hasMore ? (
      <View style={styles.listFooter}>
        <Text style={styles.muted}>{t('picker.allLoaded')}</Text>
      </View>
    ) : null;

  const destinationName = destination?.path ?? t('library.uncategorised');

  return (
    <View style={styles.root}>
      <ThumbnailGrid
        items={items}
        header={header}
        footer={footer}
        columns={4}
        selection={selectionMap}
        onPressItem={toggleItem}
        onEndReached={loadMore}
        bottomInset={insets.bottom + 180}
        empty={
          access !== 'denied' && status === 'ready' ? (
            <Text style={styles.muted}>{t('picker.empty')}</Text>
          ) : null
        }
      />

      {access !== 'denied' ? (
        <View style={[styles.bar, { paddingBottom: insets.bottom + spacing.lg }]}>
          <View style={styles.barRow}>
            <Text style={styles.barLabel}>{t('picker.importTo')}</Text>
            <Pressable
              onPress={() => setChoosingFolder(true)}
              style={styles.folderButton}
              accessibilityRole="button">
              <Text style={styles.folderButtonLabel} numberOfLines={1}>
                {destinationName}
              </Text>
              <Text style={styles.chevron}>⌄</Text>
            </Pressable>
          </View>

          <View style={styles.barRow}>
            <View style={styles.barText}>
              <Text style={styles.switchTitle}>{t('picker.deleteTitle')}</Text>
              <Text style={styles.switchHint}>{t('picker.deleteHint')}</Text>
            </View>
            <Switch
              value={deleteOriginals}
              onValueChange={setDeleteOriginals}
              trackColor={{ false: colors.border, true: colors.accent }}
              thumbColor="#FFFFFF"
              accessibilityLabel={t('picker.deleteTitle')}
            />
          </View>

          <Pressable
            onPress={startImport}
            disabled={selected.length === 0}
            style={[
              styles.importButton,
              selected.length === 0 && styles.importDisabled,
            ]}
            accessibilityRole="button">
            <Text style={styles.importLabel}>
              {selected.length === 0
                ? t('picker.importNone')
                : t('picker.importCount', { count: String(selected.length) })}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <Modal
        visible={choosingFolder}
        animationType="slide"
        transparent
        onRequestClose={() => setChoosingFolder(false)}>
        <Pressable
          style={styles.scrim}
          onPress={() => setChoosingFolder(false)}
          accessibilityRole="button"
          accessibilityLabel={t('common.cancel')}
        />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xl }]}>
          <Text style={styles.sheetTitle}>{t('picker.chooseFolder')}</Text>
          <ScrollView style={styles.sheetList}>
            <Pressable
              onPress={() => {
                setDestination(null);
                setChoosingFolder(false);
              }}
              style={styles.sheetRow}
              accessibilityRole="button">
              <Text style={styles.sheetRowLabel}>
                {t('library.uncategorised')}
              </Text>
              {destination === null ? (
                <Text style={styles.sheetTick}>✓</Text>
              ) : null}
            </Pressable>
            {folders.map(folder => (
              <Pressable
                key={folder.id}
                onPress={() => {
                  setDestination(folder);
                  setChoosingFolder(false);
                }}
                style={styles.sheetRow}
                accessibilityRole="button">
                <Text style={styles.sheetRowLabel} numberOfLines={1}>
                  {folder.path}
                </Text>
                {destination?.id === folder.id ? (
                  <Text style={styles.sheetTick}>✓</Text>
                ) : null}
              </Pressable>
            ))}
          </ScrollView>
          <Pressable
            onPress={() => {
              setChoosingFolder(false);
              navigation.navigate('NewFolder');
            }}
            style={styles.sheetNew}
            accessibilityRole="button">
            <Text style={styles.sheetNewLabel}>{t('picker.newFolder')}</Text>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heading: {
    color: colors.textPrimary,
    fontSize: fontSize.title,
    fontWeight: '700',
  },
  clear: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  clearLabel: {
    color: colors.accent,
    fontSize: fontSize.body,
    fontWeight: '500',
  },
  muted: {
    color: colors.textSecondary,
    fontSize: fontSize.label,
    lineHeight: 20,
  },
  centered: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.lg,
  },
  listFooter: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.lg,
  },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: spacing.md,
    paddingHorizontal: 20,
    gap: spacing.sm,
    backgroundColor: colors.tabBar,
    borderTopWidth: 1,
    borderTopColor: '#232830',
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.lg,
  },
  barLabel: {
    color: colors.textSecondary,
    fontSize: fontSize.chip,
  },
  barText: {
    flex: 1,
    minWidth: 0,
  },
  folderButton: {
    flexShrink: 1,
    maxWidth: '70%',
    height: MIN_TOUCH,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  folderButtonLabel: {
    flexShrink: 1,
    color: colors.textPrimary,
    fontSize: fontSize.chip,
    fontWeight: '600',
  },
  chevron: {
    color: colors.textPrimary,
    fontSize: fontSize.chip,
  },
  archiveRow: {
    marginTop: spacing.sm,
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: 14,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  pressed: {
    opacity: 0.6,
  },
  archiveText: {
    flex: 1,
  },
  archiveLabel: {
    color: colors.textPrimary,
    fontSize: fontSize.body,
    fontWeight: '600',
  },
  archiveHint: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: fontSize.meta,
    lineHeight: 16,
  },
  archiveChevron: {
    color: colors.textSecondary,
    fontSize: fontSize.chip,
  },
  switchTitle: {
    color: colors.textPrimary,
    fontSize: fontSize.body,
    fontWeight: '600',
  },
  switchHint: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: fontSize.meta,
    lineHeight: 16,
  },
  importButton: {
    marginTop: spacing.sm,
    height: 48,
    borderRadius: radius.button,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  importDisabled: {
    opacity: 0.4,
  },
  importLabel: {
    color: colors.onAccent,
    fontSize: 16,
    fontWeight: '600',
  },
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
  },
  sheet: {
    paddingTop: spacing.md,
    paddingHorizontal: 20,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    backgroundColor: colors.card,
  },
  sheetTitle: {
    marginBottom: spacing.sm,
    color: colors.textPrimary,
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '600',
  },
  sheetList: {
    maxHeight: 280,
  },
  sheetRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  sheetRowLabel: {
    flexShrink: 1,
    color: colors.textPrimary,
    fontSize: fontSize.body,
  },
  sheetTick: {
    color: colors.accent,
    fontSize: fontSize.body,
    fontWeight: '700',
  },
  sheetNew: {
    marginTop: spacing.sm,
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
  },
  sheetNewLabel: {
    color: colors.accent,
    fontSize: fontSize.body,
    fontWeight: '600',
  },
});
