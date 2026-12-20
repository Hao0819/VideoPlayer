import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  TextInput,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useI18n } from '../i18n/I18nProvider';
import {
  listFolderTree,
  moveAssets,
  setFolderParent,
  type FolderPath,
} from '../db';
import { ActionSheet, type SheetAction } from '../components/ActionSheet';
import { copyAssets } from '../services/assetActions';
import { UNCATEGORISED_ID } from '../services/library';
import { MIN_TOUCH, colors, fontSize, radius, spacing } from '../theme';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'MoveTo'>;

/**
 * 4 Move to folder, for items or for a folder.
 *
 * A destination is picked and the move happens at once: there is no confirm
 * button, because picking the folder is the decision and a move is undone by
 * moving back. Items are asked move-or-copy afterwards; a folder is not,
 * because copying one would have to mean copying everything in it, and that
 * is not what anyone filing a folder is asking for.
 *
 * One level at a time, as a folder tree is read. Listing every folder at
 * once by its full path put "kakao" and its eleven children on the screen
 * as twelve rows of nearly the same words, and a library of a few hundred
 * folders is not a list anybody finds anything in.
 *
 * A row with folders inside it opens; a row with none is the destination.
 * The folder being stood in is chosen from the row at the top of its own
 * level, so putting something in "kakao" itself and putting it in one of
 * kakao's folders are the same two taps rather than two different ideas.
 *
 * Search is the way past the walk: it matches full paths across the whole
 * tree and its results are picked directly, so a folder whose name is known
 * is still one word away rather than three levels down.
 *
 * Creating a folder here reuses the NewFolder sheet rather than growing a
 * second name field. This screen re-reads its list whenever it regains focus,
 * so the new folder is waiting when that sheet closes.
 */
export function MoveToScreen({ route, navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { assetIds, fromFolderId, moveFolderIds } = route.params;

  /**
   * The folders being moved, as a set for the lookups below.
   *
   * useMemo on the array's identity: a new array arrives with every render
   * of the screen that navigated here, and rebuilding the set each time
   * would restart the load effect that depends on it.
   */
  const moving = useMemo(
    () => new Set(moveFolderIds ?? []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [(moveFolderIds ?? []).join(',')],
  );
  /** Whether this is a folder move at all, as opposed to moving items. */
  const movingFolders = moving.size > 0;
  const { t } = useI18n();

  const [folders, setFolders] = useState<readonly FolderPath[]>([]);
  /** The folder being moved, when one is. Its name heads the sheet. */
  const [movingName, setMovingName] = useState('');

  /**
   * Narrows the list as it is typed.
   *
   * Matched against the whole path, so "真白 / 第二季" is found by either
   * half of it, and a folder deep in a tree is one word away rather than a
   * scroll away. Not a database query: every folder is already here, and a
   * query per keystroke would be slower than looking at an array.
   */
  const [query, setQuery] = useState('');

  const matching = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle === '') return folders;
    return folders.filter(
      folder =>
        folder.id !== fromFolderId &&
        folder.path.toLowerCase().includes(needle),
    );
  }, [folders, query, fromFolderId]);
  /**
   * The folder being stood in, or null for the top level.
   *
   * Only ever set to something in `folders`, so a level cannot outlive
   * the folder it belongs to.
   */
  const [at, setAt] = useState<string | null>(null);

  const here = useMemo(
    () => (at === null ? undefined : folders.find(folder => folder.id === at)),
    [at, folders],
  );

  /** The folders directly inside the level being stood in. */
  const children = useMemo(
    () => folders.filter(folder => (folder.parentId ?? null) === at),
    [folders, at],
  );

  /** Whether a folder has anything to open into. */
  const hasChildren = useCallback(
    (id: string) => folders.some(folder => folder.parentId === id),
    [folders],
  );

  /**
   * Whether a folder can be the destination.
   *
   * Where the items already are cannot: it is still listed, because the
   * way to its subfolders runs through it, but choosing it would be a move
   * to where they already sit.
   */
  const canChoose = useCallback(
    (id: string) => id !== fromFolderId,
    [fromFolderId],
  );

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      listFolderTree()
        .then(next => {
          if (cancelled) return;
          setMovingName(
            next.find(folder => moving.has(folder.id))?.name ?? '',
          );

          // A folder cannot be moved into itself or into anything inside
          // it: that would cut the branch off from the top level, where
          // nothing could ever reach it again. Walking up from each
          // candidate is enough to find out, and the tree is small.
          const parents = new Map(
            next.map(folder => [folder.id, folder.parentId]),
          );
          const underMoved = (id: string): boolean => {
            for (
              let step: string | undefined = id;
              step !== undefined;
              step = parents.get(step)
            ) {
              if (moving.has(step)) return true;
            }
            return false;
          };

          // Only what cannot be walked through at all is dropped: a
          // folder being moved, and everything inside it, since putting a
          // folder inside itself cuts the branch off from the top level.
          //
          // Where the items already are is NOT dropped. It cannot be the
          // destination, but it can be on the way to one -- dropping
          // "kakao" when the items are already in kakao took every folder
          // inside kakao off the screen with it.
          const shown = next.filter(
            folder => !(movingFolders && underMoved(folder.id)),
          );
          setFolders(shown);
          setLoading(false);

          // Just made one. Only when exactly one is new: two at once, or
          // none, leaves nothing obvious to offer, and guessing wrong here
          // would put files somewhere the user did not choose.
          const before = awaitingNew.current;
          awaitingNew.current = null;
          if (before !== null) {
            const fresh = shown.filter(folder => !before.has(folder.id));
            if (fresh.length === 1 && fresh[0] !== undefined) {
              setPending({ id: fresh[0].id, name: fresh[0].path });
            }
          }
        })
        .catch(() => {
          if (cancelled) return;
          // Dropped, or the next read would treat a folder that was already
          // here as the one just made.
          awaitingNew.current = null;
          setFailed(true);
          setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }, [moving, movingFolders]),
  );

  /**
   * The folders that were here before the new-folder sheet was opened.
   *
   * A folder is made to put something in it, so when one appears while this
   * screen is open it is offered as the destination the moment the sheet
   * closes, rather than leaving the user to find their own folder in the
   * list and tap it. Null means no folder is being awaited.
   *
   * Compared by what was there rather than by asking the sheet what it made:
   * the sheet writes to the database and closes, telling nobody, and a route
   * param back from it would have to survive the user cancelling, making two
   * folders, or making none.
   */
  const awaitingNew = useRef<ReadonlySet<string> | null>(null);

  /**
   * The destination, once picked, while the choice of what to do with it is
   * still open. Null id is Uncategorised, which is why this is an object and
   * not just the id.
   */
  const [pending, setPending] = useState<{
    id: string | null;
    name: string;
  } | null>(null);

  const moveTo = useCallback(
    (folderId: string | null, name: string) => {
      if (busy) return;
      setFailed(false);
      if (!movingFolders) {
        setPending({ id: folderId, name });
        return;
      }
      // Folders go straight away: there is no copy to choose between.
      //
      // One after another rather than all at once. Each move checks that it
      // is not making a cycle, and that check reads the tree the one before
      // it has just changed.
      setBusy(true);
      (async () => {
        for (const id of moving) {
          await setFolderParent(id, folderId);
        }
      })()
        .then(() => navigation.goBack())
        .catch(() => {
          setFailed(true);
          setBusy(false);
        });
    },
    [busy, moving, movingFolders, navigation],
  );

  /**
   * Both ways of putting the items in the chosen folder.
   *
   * Asked after the destination rather than before it, because until there
   * is somewhere to put them the difference between the two does not mean
   * anything yet.
   */
  const run = useCallback(
    (copy: boolean) => {
      if (pending === null || busy) return;
      setBusy(true);
      const work = copy
        ? copyAssets(assetIds, pending.id).then(result => {
            if (result.failed > 0) throw new Error('partial');
          })
        : moveAssets(assetIds, pending.id).then(() => undefined);
      work
        .then(() => navigation.goBack())
        .catch(() => {
          // The sheet stays open on failure: closing it would look like it
          // went through.
          setPending(null);
          setFailed(true);
          setBusy(false);
        });
    },
    [assetIds, busy, navigation, pending],
  );

  const destinationActions: SheetAction[] = [
    { label: t('moveTo.moveHere'), onPress: () => run(false) },
    { label: t('moveTo.copyHere'), onPress: () => run(true) },
  ];

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + spacing.xl },
      ]}>
      <Text style={styles.title}>
        {!movingFolders
          ? t('moveTo.title')
          : t('moveTo.folderTitle')}
      </Text>
      <Text style={styles.subtitle}>
        {!movingFolders
          ? t('moveTo.subtitle', { count: String(assetIds.length) })
          : moving.size === 1
            ? t('moveTo.folderSubtitle', { name: movingName })
            : t('moveTo.foldersSubtitle', { count: String(moving.size) })}
      </Text>

      {/*
        Hidden while there is almost nothing to search. A field that filters
        four rows is one more thing on the screen and no help at all.
      */}
      {!loading && folders.length >= SEARCH_FROM ? (
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('moveTo.search')}
          placeholderTextColor={colors.textSecondary}
          style={styles.search}
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="while-editing"
        />
      ) : null}

      {failed ? <Text style={styles.error}>{t('moveTo.failed')}</Text> : null}

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : null}

      {/* Searching looks through the whole tree, so the level steps aside. */}
      {!loading && query.trim() !== ''
        ? matching.map(folder => (
            <Pressable
              key={folder.id}
              onPress={() => moveTo(folder.id, folder.path)}
              disabled={busy}
              style={styles.row}
              accessibilityRole="button">
              <Text style={styles.rowLabel} numberOfLines={1}>
                {folder.path}
              </Text>
            </Pressable>
          ))
        : null}

      {!loading && query.trim() === '' ? (
        <>
          {/* Back up a level, named so it says what is being left. */}
          {here !== undefined ? (
            <Pressable
              onPress={() => setAt(here.parentId ?? null)}
              disabled={busy}
              style={styles.row}
              accessibilityRole="button">
              <Text style={styles.up} numberOfLines={1}>
                {'\u2039  ' + here.path}
              </Text>
            </Pressable>
          ) : null}

          {/*
            Choosing the level being stood in.

            At the top that is out of every folder: for items,
            Uncategorised, where an asset with no folder lives; for a
            folder, the top level of the library. Both are "folder_id is
            null" and the same choice -- but calling a folder
            "Uncategorised" would be wrong, since a folder is never in
            that bucket.

            Inside a folder it is that folder, which is how something goes
            into "kakao" rather than into one of kakao's folders.
          */}
          {here === undefined ? (
            movingFolders || fromFolderId !== UNCATEGORISED_ID ? (
              <Pressable
                onPress={() =>
                  moveTo(
                    null,
                    !movingFolders
                      ? t('library.uncategorised')
                      : t('moveTo.top'),
                  )
                }
                disabled={busy}
                style={[styles.row, styles.hereRow]}
                accessibilityRole="button">
                <Text style={styles.hereLabel}>
                  {!movingFolders
                    ? t('library.uncategorised')
                    : t('moveTo.top')}
                </Text>
              </Pressable>
            ) : null
          ) : canChoose(here.id) ? (
            <Pressable
              onPress={() => moveTo(here.id, here.path)}
              disabled={busy}
              style={[styles.row, styles.hereRow]}
              accessibilityRole="button">
              <Text style={styles.hereLabel} numberOfLines={1}>
                {t('moveTo.putHere', { name: here.name })}
              </Text>
            </Pressable>
          ) : (
            <Text style={styles.already}>
              {t('moveTo.alreadyHere', { name: here.name })}
            </Text>
          )}

          {children.map(folder => {
            const open = hasChildren(folder.id);
            return (
              <Pressable
                key={folder.id}
                // A folder with folders inside it opens; one with none is
                // the destination. Either way the tap does the only thing
                // that folder can do next.
                onPress={() =>
                  open ? setAt(folder.id) : moveTo(folder.id, folder.path)
                }
                disabled={busy || (!open && !canChoose(folder.id))}
                style={styles.row}
                accessibilityRole="button">
                <Text
                  style={[
                    styles.rowLabel,
                    !open && !canChoose(folder.id) && styles.rowMuted,
                  ]}
                  numberOfLines={1}>
                  {folder.name}
                </Text>
                {open ? <Text style={styles.chevron}>{'\u203A'}</Text> : null}
              </Pressable>
            );
          })}

          {children.length === 0 && here !== undefined ? (
            <Text style={styles.empty}>{t('moveTo.noSubfolders')}</Text>
          ) : null}
        </>
      ) : null}

      {!loading && matching.length === 0 && query.trim() !== '' ? (
        <Text style={styles.empty}>
          {t('moveTo.noMatch', { query: query.trim() })}
        </Text>
      ) : null}

      {!loading &&
      folders.length === 0 &&
      query.trim() === '' &&
      fromFolderId === UNCATEGORISED_ID ? (
        <Text style={styles.empty}>{t('moveTo.noFolders')}</Text>
      ) : null}

      <Pressable
        onPress={() => {
          // Remembered now, while the list is still the old one.
          //
          // Not for a folder move: picking a destination there acts at once
          // rather than asking, so offering the new folder would move the
          // folder into it without the user having said to.
          awaitingNew.current =
            !movingFolders
              ? new Set(folders.map(folder => folder.id))
              : null;
          // Made inside the level being stood in, not at the top. Walking
          // into kakao and then making a folder means making one in kakao;
          // dropping it at the top would undo the walk.
          navigation.navigate(
            'NewFolder',
            here === undefined
              ? undefined
              : { parentId: here.id, parentName: here.name },
          );
        }}
        disabled={busy}
        style={styles.row}
        accessibilityRole="button">
        <Text style={styles.newLabel}>{t('moveTo.newFolder')}</Text>
      </Pressable>

      <Pressable
        onPress={navigation.goBack}
        style={styles.cancel}
        accessibilityRole="button">
        <Text style={styles.cancelLabel}>{t('common.cancel')}</Text>
      </Pressable>

      <ActionSheet
        visible={pending !== null}
        onClose={() => setPending(null)}
        title={pending?.name ?? ''}
        actions={destinationActions}
      />
    </ScrollView>
  );
}

/** How many folders there have to be before a search field earns its place. */
const SEARCH_FROM = 8;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingTop: spacing.lg,
    paddingHorizontal: 20,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700',
  },
  subtitle: {
    marginTop: spacing.xs,
    marginBottom: spacing.md,
    color: colors.textSecondary,
    fontSize: fontSize.label,
    lineHeight: 18,
  },
  error: {
    marginBottom: spacing.sm,
    color: colors.danger,
    fontSize: fontSize.label,
    lineHeight: 18,
  },
  centered: {
    paddingVertical: spacing.lg,
  },
  search: {
    minHeight: MIN_TOUCH,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    backgroundColor: colors.surfaceRaised,
    color: colors.textPrimary,
    fontSize: fontSize.body,
  },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#1E2229',
  },
  up: {
    color: colors.textSecondary,
    fontSize: fontSize.label,
  },
  hereRow: {
    borderBottomColor: colors.accent,
  },
  hereLabel: {
    flex: 1,
    color: colors.accent,
    fontSize: fontSize.body,
    fontWeight: '600',
  },
  already: {
    paddingVertical: spacing.sm,
    color: colors.textSecondary,
    fontSize: fontSize.label,
  },
  chevron: {
    marginLeft: spacing.sm,
    color: colors.textSecondary,
    fontSize: 22,
  },
  rowMuted: {
    color: colors.textSecondary,
  },
  rowLabel: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: fontSize.body,
  },
  newLabel: {
    color: colors.accent,
    fontSize: fontSize.body,
    fontWeight: '600',
  },
  empty: {
    paddingVertical: spacing.md,
    color: colors.textSecondary,
    fontSize: fontSize.label,
    lineHeight: 20,
  },
  cancel: {
    marginTop: spacing.lg,
    minHeight: MIN_TOUCH,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelLabel: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '500',
  },
});
