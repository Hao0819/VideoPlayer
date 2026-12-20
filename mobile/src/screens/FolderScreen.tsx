import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ActionSheet, type SheetAction } from '../components/ActionSheet';
import { ThumbnailGrid } from '../components/ThumbnailGrid';
import { FolderCard, folderCountLabel } from '../components/FolderCard';
import { NoticeCard } from '../components/NoticeCard';
import { MEDIA_DIR } from '../services/importMedia';
import { useFolderUnlock } from '../hooks/useFolderUnlock';
import { useI18n } from '../i18n/I18nProvider';
import { isComicOn, setComicOn } from '../services/playbackPrefs';
import {
  deleteFolder,
  getFolder,
  listFolderTree,
  renameFolder,
  setFolderCover,
  setFolderPinned,
  setFolderPrivate,
  sortFolderByName,
} from '../db';
import { lockStatus } from '../services/biometric';
import type { LockStatus } from '../services/biometric';
import { deleteAssets, exportToGallery } from '../services/assetActions';
import {
  UNCATEGORISED_ID,
  fillDimensions,
  fillThumbnails,
  loadFolderContents,
  type Folder,
} from '../services/library';
import { applyOrder, isReversed, setReversed } from '../services/folderOrder';
import type { MediaItem } from '../services/mediaLibrary';
import { MIN_TOUCH, colors, fontSize, radius, spacing } from '../theme';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Folder'>;

const MAX_NAME_LENGTH = 60;

/**
 * 3 Folder contents.
 *
 * Two modes. Normally a tap opens the item; a long press turns on selection,
 * after which a tap picks and unpicks and the bar at the bottom acts on what
 * is picked. Long press rather than a permanent "select" button, because
 * opening something is what people do here most of the time.
 *
 * The folder's own rename and delete are in the "..." menu. The design has no
 * artboard for either, so they follow the sheets this app already uses rather
 * than inventing a new shape.
 */
export function FolderScreen({ route, navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { folderId } = route.params;
  const { t } = useI18n();

  // The name can change here, so the route's copy is only the starting value.
  const [name, setName] = useState(route.params.name);
  const [items, setItems] = useState<readonly MediaItem[]>([]);
  /** The folders inside this one, listed above its own items. */
  const [folders, setFolders] = useState<readonly Folder[]>([]);
  const [videoCount, setVideoCount] = useState(0);
  const [photoCount, setPhotoCount] = useState(0);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [choosingCover, setChoosingCover] = useState(
    route.params.chooseCover === true,
  );
  const [reversed, setReversedState] = useState(false);
  const [isPrivate, setIsPrivate] = useState(route.params.locked === true);
  /**
   * Whether this folder is pinned, read when the screen opens.
   *
   * Not a route param: the library passes what it drew, and the pin can be
   * changed from here, so the one thing that must be right is what the
   * database says.
   */
  const [pinned, setPinned] = useState(false);
  /** The "where is this folder" card, when it is up. */
  const [whereIs, setWhereIs] = useState<string | null>(null);
  const [lockable, setLockable] = useState<LockStatus | null>(null);
  const [busy, setBusy] = useState(false);
  // True until the folder has been read once. Without it the grid's empty
  // state is what the screen opens on, so a folder with things in it says
  // it is empty for as long as the read takes.
  const [loading, setLoading] = useState(true);

  /** Picked asset ids, in the order picked; empty means normal mode. */
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [selecting, setSelecting] = useState(false);

  const [menuOpen, setMenuOpen] = useState(false);

  /**
   * Whether photos in here are read as pages.
   *
   * The same stored setting the photo screen reads, so turning it on from
   * the header and turning it off from inside a photo are the same switch
   * rather than two that can disagree.
   */
  const [comic, setComic] = useState(false);

  // Read on every visit, not just the first. The same setting can be turned
  // off from inside a photo, and the header has to say what is actually true
  // when the user comes back out.
  useFocusEffect(
    useCallback(() => {
      let live = true;
      isComicOn()
        .then(on => {
          if (live) setComic(on);
        })
        .catch(() => {
          // Left as it was; off is the default.
        });
      return () => {
        live = false;
      };
    }, []),
  );

  // Computed from the current value rather than inside the updater: React may
  // call an updater more than once for one update, and writing the setting
  // from in there would store whatever the second call happened to see.
  const toggleComic = useCallback(() => {
    const next = !comic;
    setComic(next);
    setComicOn(next).catch(() => {
      // On for this sitting either way; only remembering it failed.
    });
  }, [comic]);
  const [confirmFolderDelete, setConfirmFolderDelete] = useState(false);
  const [confirmItemDelete, setConfirmItemDelete] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState('');

  // Uncategorised is the absence of a folder row, not a folder: there is
  // nothing to rename and nothing to delete.
  const isRealFolder = folderId !== UNCATEGORISED_ID;

  // Whether this phone can ask at all, and why not when it cannot. The
  // option is shown either way: one that quietly is not there gives nobody a
  // way to find out what the phone said.
  useEffect(() => {
    let live = true;
    lockStatus().then(value => {
      if (live) setLockable(value);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    let live = true;
    isReversed(folderId).then(value => {
      if (live) setReversedState(value);
    });
    return () => {
      live = false;
    };
  }, [folderId]);

  const toggleReversed = useCallback(() => {
    setReversedState(prev => {
      const next = !prev;
      setReversed(folderId, next).catch(() => {});
      return next;
    });
  }, [folderId]);

  // Reversing is a way of reading the folder, not a change to what is in it.
  const shown = useMemo(() => applyOrder(items, reversed), [items, reversed]);

  /**
   * Going one level down. push, not navigate: navigate would reuse this very
   * screen and only swap its params, so the way back out would skip every
   * level at once instead of going up one.
   *
   * A locked subfolder is checked first, by the same hook the library uses.
   */
  const enterChild = useCallback(
    (child: Folder) => {
      navigation.push('Folder', {
        folderId: child.id,
        name: child.name,
        locked: child.locked,
      });
    },
    [navigation],
  );

  const {
    open: openChild,
    notice: lockNotice,
    clearNotice,
  } = useFolderUnlock(enterChild, child => child.name);

  /**
   * Subfolders two to a row, the way the library lays them out.
   *
   * Chunked here rather than given to a second FlatList: the grid below is
   * already a list, and a list inside another list's header scrolls badly
   * and measures worse. There are never many folders on one screen, so a
   * plain row of cards costs nothing.
   */
  const childRows = useMemo(() => {
    const rows: Folder[][] = [];
    for (let i = 0; i < folders.length; i += 2) {
      rows.push([...folders.slice(i, i + 2)]);
    }
    return rows;
  }, [folders]);

  const reload = useCallback(
    () =>
      loadFolderContents(folderId)
        .then(next => {
          setItems(next.items);
          setFolders(next.folders);
          setVideoCount(next.videoCount);
          setPhotoCount(next.photoCount);
          setFailed(false);
        })
        .catch(() => {
          setItems([]);
          setFolders([]);
          setFailed(true);
        }),
    [folderId],
  );

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      // Whether it is pinned, for the menu to offer the other one. Its own
      // read: the contents say nothing about the folder holding them.
      getFolder(folderId)
        .then(folder => {
          if (!cancelled) setPinned(folder?.pinnedAt !== undefined);
        })
        .catch(() => {});

      loadFolderContents(folderId)
        .then(next => {
          if (cancelled) return;
          setItems(next.items);
          setFolders(next.folders);
          setVideoCount(next.videoCount);
          setPhotoCount(next.photoCount);
          setFailed(false);
          setLoading(false);
          // Both of these run after the grid is up, and the folder is read
          // again only if something came of them.
          //
          // The measuring is for the reader, which is not open yet and is
          // the point: it needs every page's height at once, and browsing
          // the grid is the only stretch of time it can have them measured
          // in. Thumbnails first -- those change what is on the screen in
          // front of the user, where the sizes change what happens next.
          return fillThumbnails(folderId)
            .then(made => {
              if (!cancelled && made) return reload();
            })
            .then(() => (cancelled ? false : fillDimensions(folderId)))
            .then(measured => {
              if (!cancelled && measured) return reload();
            });
        })
        .catch(() => {
          if (cancelled) return;
          setItems([]);
          setFailed(true);
          setLoading(false);
        });
      // Coming back from a move, what was picked has left this folder, so
      // the selection is dropped rather than left pointing at absent rows.
      setSelected([]);
      setSelecting(false);
      return () => {
        cancelled = true;
      };
    }, [folderId, reload]),
  );

  /** Keyed by uri, because that is what the grid draws its badges from. */
  const selection = useMemo(() => {
    if (!selecting) return undefined;
    const order = new Map<string, number>();
    selected.forEach((id, i) => {
      const item = items.find(entry => entry.assetId === id);
      if (item) order.set(item.uri, i + 1);
    });
    return order;
  }, [selecting, selected, items]);

  const toggle = useCallback((item: MediaItem) => {
    const id = item.assetId;
    if (!id) return;
    setSelected(prev =>
      prev.includes(id) ? prev.filter(entry => entry !== id) : [...prev, id],
    );
  }, []);

  /**
   * Pick everything, or drop it all when everything is already picked.
   *
   * Items with no row are left out rather than counted: every action in the
   * bar below works on rows, so a count that included them would promise
   * more than the buttons could do.
   */
  const toggleAll = useCallback(() => {
    const ids = shown
      .map(item => item.assetId)
      .filter((id): id is string => id !== undefined);
    setSelected(prev => (prev.length >= ids.length ? [] : ids));
  }, [shown]);

  const onPressItem = useCallback(
    (item: MediaItem) => {
      if (selecting) {
        toggle(item);
        return;
      }
      if (choosingCover) {
        // The menu that starts this is only drawn for a real folder, so
        // there is a folder row to put the cover on.
        if (item.assetId === undefined) return;
        setChoosingCover(false);
        setNote(null);
        setFolderCover(folderId, item.assetId)
          .then(() => setNote(t('folder.coverSet')))
          .catch(() => setNote(t('folder.coverFailed')));
        return;
      }
      if (item.type === 'video') {
        navigation.navigate('Player', {
          uri: item.uri,
          assetId: item.assetId,
          folderId,
          title: item.filename,
        });
      } else if (item.assetId) {
        navigation.navigate('Photo', { assetId: item.assetId, folderId });
      }
    },
    [selecting, choosingCover, toggle, navigation, folderId, t],
  );

  const onLongPressItem = useCallback(
    (item: MediaItem) => {
      // Picking a cover is a single tap. Nothing good comes of starting a
      // multi-selection underneath it.
      if (selecting || choosingCover) return;
      setSelecting(true);
      toggle(item);
    },
    [selecting, choosingCover, toggle],
  );

  const endSelecting = useCallback(() => {
    setSelecting(false);
    setSelected([]);
  }, []);

  const cancelCover = useCallback(() => {
    setChoosingCover(false);
    setNote(null);
  }, []);

  // One of the two modes that take over the header, or neither.
  const picking = selecting || choosingCover;

  /**
   * The title and the "..." live in the stack's own header.
   *
   * This screen used to draw its own row under that header, which gave it two
   * back arrows and two top insets. The header was already there, so the row
   * went instead of the header.
   *
   * In selection mode the back arrow is replaced rather than hidden: it would
   * leave the folder, and what that control should do there is cancel.
   */
  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: selecting
        ? t('folder.selectedCount', { count: String(selected.length) })
        : choosingCover
          ? t('folder.chooseCover')
          : name,
      headerTitleAlign: 'center',
      headerBackVisible: !picking,
      headerLeft: picking
        ? () => (
            <Pressable
              onPress={selecting ? endSelecting : cancelCover}
              style={styles.headerButton}
              accessibilityRole="button">
              <Text style={styles.cancel}>{t('common.cancel')}</Text>
            </Pressable>
          )
        : undefined,
      headerRight: selecting
        ? () => (
            <Pressable
              onPress={toggleAll}
              style={styles.headerButton}
              accessibilityRole="button">
              <Text style={styles.cancel}>{t('folder.selectAll')}</Text>
            </Pressable>
          )
        : !picking
          ? () => (
              <View style={styles.headerRight}>
                {/*
                  Comic mode is set here rather than only inside a photo: it
                  is how this folder is going to be read, which is known
                  before opening anything in it.
                */}
                <Pressable
                  onPress={toggleComic}
                  style={styles.headerButton}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: comic }}
                  accessibilityLabel={t('common.comicMode')}>
                  <Text style={[styles.icon, comic && styles.iconOn]}>▤</Text>
                </Pressable>

                <Pressable
                  onPress={() => setMenuOpen(true)}
                  style={styles.headerButton}
                  accessibilityRole="button"
                  accessibilityLabel={t('common.moreActions')}>
                  <Text style={styles.icon}>⋯</Text>
                </Pressable>
              </View>
            )
          : undefined,
    });
  }, [
    navigation,
    selecting,
    choosingCover,
    picking,
    selected.length,
    name,
    isRealFolder,
    endSelecting,
    cancelCover,
    toggleAll,
    comic,
    toggleComic,
    t,
  ]);

  const onRename = useCallback(() => {
    const next = draftName.trim();
    if (next.length === 0) return;
    setRenaming(false);
    renameFolder(folderId, next)
      .then(() => {
        setName(next);
        // Keep the route in step, or going back and forward shows the old
        // name again.
        navigation.setParams({ name: next });
      })
      .catch(() => setNote(t('folder.renameFailed')));
  }, [draftName, folderId, navigation, t]);

  const onDeleteFolder = useCallback(() => {
    setConfirmFolderDelete(false);
    deleteFolder(folderId)
      .then(() => navigation.goBack())
      .catch(() => setNote(t('folder.deleteFolderFailed')));
  }, [folderId, navigation, t]);

  const onExport = useCallback(() => {
    if (busy || selected.length === 0) return;
    setBusy(true);
    setNote(t('folder.exporting'));
    exportToGallery(selected)
      .then(result => {
        setNote(
          result.skipped > 0
            ? t('folder.exportedWithSkips', {
                ok: String(result.ok),
                failed: String(result.failed),
                skipped: String(result.skipped),
              })
            : result.toDownloads > 0
              ? t('folder.exportedToDownloads', {
                  ok: String(result.ok),
                  failed: String(result.failed),
                  downloads: String(result.toDownloads),
                })
              : t('folder.exported', {
                  ok: String(result.ok),
                  failed: String(result.failed),
                }),
        );
        endSelecting();
      })
      .catch(() => setNote(t('folder.exportFailed')))
      .finally(() => setBusy(false));
  }, [busy, selected, endSelecting, t]);

  const onDeleteItems = useCallback(() => {
    setConfirmItemDelete(false);
    if (busy || selected.length === 0) return;
    setBusy(true);
    deleteAssets(selected)
      .then(result => {
        setNote(
          t('folder.deleted', {
            ok: String(result.ok),
            failed: String(result.failed),
          }),
        );
        endSelecting();
        return reload();
      })
      .catch(() => setNote(t('folder.deleteFailed')))
      .finally(() => setBusy(false));
  }, [busy, selected, endSelecting, reload, t]);

  // Reversing is how you read any folder, Uncategorised included. The rest
  // need a folder row to act on, and Uncategorised is the absence of one.
  const folderActions: SheetAction[] = [
    {
      label: t('folder.sortByName'),
      onPress: () => {
        setMenuOpen(false);
        setNote(null);
        sortFolderByName(folderId === UNCATEGORISED_ID ? null : folderId)
          .then(() => reload())
          .then(() => setNote(t('folder.sortedByName')))
          .catch(() => setNote(t('folder.sortFailed')));
      },
    },
    {
      label: t('folder.reverse'),
      onPress: () => {
        setMenuOpen(false);
        setNote(null);
        toggleReversed();
      },
    },
  ];

  if (isRealFolder) {
    folderActions.push(
      {
        label: t('folder.setCover'),
        onPress: () => {
          setMenuOpen(false);
          setNote(null);
          setChoosingCover(true);
        },
      },
      {
        label: t('folder.rename'),
        onPress: () => {
          setMenuOpen(false);
          setDraftName(name);
          setRenaming(true);
        },
      },
    );

    folderActions.push({
      label: isPrivate ? t('folder.makeOpen') : t('folder.makePrivate'),
      onPress: () => {
        setMenuOpen(false);

        // A lock on a phone that cannot verify anyone is a folder nobody can
        // open, so it is refused -- but it says why, and taking an existing
        // lock off is always allowed, or a folder locked on another phone
        // would be stuck shut.
        if (lockable !== 'ok' && !isPrivate) {
          setNote(
            lockable === 'none_enrolled'
              ? t('folder.lockNeedsEnrolment')
              : lockable === 'no_hardware'
                ? t('folder.lockNoHardware')
                : t('folder.lockUnavailable', { reason: lockable ?? 'pending' }),
          );
          return;
        }

        const next = !isPrivate;
        setFolderPrivate(folderId, next)
          .then(() => {
            setIsPrivate(next);
            setNote(next ? t('folder.nowPrivate') : t('folder.nowOpen'));
          })
          .catch(() => setNote(t('folder.privateFailed')));
      },
    });

    folderActions.push(
      {
        label: pinned ? t('folder.unpin') : t('folder.pin'),
        onPress: () => {
          setMenuOpen(false);
          setNote(null);
          const next = !pinned;
          setFolderPinned(folderId, next)
            .then(() => setPinned(next))
            .catch(() => setNote(t('folder.pinFailed')));
        },
      },
      {
        label: t('folder.newSubfolder'),
        onPress: () => {
          setMenuOpen(false);
          setNote(null);
          navigation.navigate('NewFolder', {
            parentId: folderId,
            parentName: name,
          });
        },
      },
      {
        // Moving the folder, not what is selected in it: the selection bar
        // has its own button for that, and it is only up while selecting.
        label: t('folder.moveFolder'),
        onPress: () => {
          setMenuOpen(false);
          setNote(null);
          navigation.navigate('MoveTo', {
            assetIds: [],
            fromFolderId: folderId,
            moveFolderIds: [folderId],
          });
        },
      },
    );

    folderActions.push({
      label: t('folder.whereIs'),
      onPress: () => {
        setMenuOpen(false);
        // The library path is this folder's names joined up, which the
        // tree already works out; walking parents here would repeat it.
        listFolderTree()
          .then(tree => {
            const here = tree.find(entry => entry.id === folderId);
            setWhereIs(
              t('folder.whereIsBody', {
                path: here?.path ?? name,
                dir: MEDIA_DIR,
              }),
            );
          })
          .catch(() => setNote(t('folder.whereIsFailed')));
      },
    });

    folderActions.push({
      label: t('folder.deleteFolder'),
      tone: 'danger',
      onPress: () => {
        setMenuOpen(false);
        setConfirmFolderDelete(true);
      },
    });
  }

  /*
    Folders first, then this folder's own items in the grid below. The same
    cards the library uses: a folder is the same thing at either level, and
    the cover is most of how one is recognised -- a row of names made the
    user read where they could have looked.
  */
  const header = (
    <View style={styles.header}>
      {childRows.map(row => (
        <View key={row[0]?.id} style={styles.childRow}>
          {row.map(child => (
            <FolderCard
              key={child.id}
              folder={child}
              countLabel={folderCountLabel(child, t)}
              lockedLabel={t('library.lockedFolder')}
              pinnedLabel={t('library.pinnedFolder')}
              onPress={() => {
                openChild(child).catch(() => clearNotice());
              }}
            />
          ))}
          {/* So a lone card keeps a card's width instead of filling the row. */}
          {row.length === 1 ? <View style={styles.childFiller} /> : null}
        </View>
      ))}

      {whereIs !== null ? (
        <Pressable
          style={styles.whereCard}
          onPress={() => setWhereIs(null)}
          accessibilityRole="button"
          accessibilityLabel={t('common.done')}>
          <Text style={styles.whereText} selectable>
            {whereIs}
          </Text>
        </Pressable>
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
                      const child = lockNotice.open;
                      clearNotice();
                      if (child !== undefined) enterChild(child);
                    },
                  },
                ]
          }
        />
      ) : null}

      <Text style={styles.meta} numberOfLines={2}>
        {note ??
          (selecting
            ? t('folder.selectHint')
            : choosingCover
              ? t('folder.chooseCoverHint')
              : folders.length > 0
                ? // The folders are part of what is in here. Without them
                  // this said "0 videos, 0 photos" over a subfolder holding
                  // a hundred and fourteen.
                  t('folder.countsWithFolders', {
                    folders: String(folders.length),
                    videos: String(videoCount),
                    photos: String(photoCount),
                  })
                : t('folder.counts', {
                    videos: String(videoCount),
                    photos: String(photoCount),
                  }))}
      </Text>
    </View>
  );

  return (
    <View style={styles.root}>
      <ThumbnailGrid
        items={shown}
        header={header}
        selection={selection}
        onPressItem={onPressItem}
        onLongPressItem={onLongPressItem}
        bottomInset={insets.bottom + (selecting ? 150 : 0)}
        empty={
          // A folder whose contents are all subfolders is not empty, and
          // saying so under the cards for them made no sense at all.
          loading || (folders.length > 0 && !failed) ? null : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>
                {failed ? t('folder.errorTitle') : t('folder.emptyTitle')}
              </Text>
              <Text style={styles.muted}>
                {failed ? t('folder.errorBody') : t('folder.emptyBody')}
              </Text>
            </View>
          )
        }
      />

      {selecting ? (
        <View style={[styles.bar, { paddingBottom: insets.bottom + spacing.md }]}>
          <Pressable
            onPress={() =>
              navigation.navigate('MoveTo', {
                assetIds: [...selected],
                fromFolderId: folderId,
              })
            }
            disabled={selected.length === 0 || busy}
            style={[
              styles.action,
              (selected.length === 0 || busy) && styles.actionDisabled,
            ]}
            accessibilityRole="button">
            <Text style={styles.actionLabel}>{t('folder.moveSelection')}</Text>
          </Pressable>

          <View style={styles.barRow}>
            <Pressable
              onPress={onExport}
              disabled={selected.length === 0 || busy}
              style={[
                styles.secondary,
                (selected.length === 0 || busy) && styles.actionDisabled,
              ]}
              accessibilityRole="button">
              <Text style={styles.secondaryLabel}>{t('folder.export')}</Text>
            </Pressable>

            <Pressable
              onPress={() => setConfirmItemDelete(true)}
              disabled={selected.length === 0 || busy}
              style={[
                styles.secondary,
                (selected.length === 0 || busy) && styles.actionDisabled,
              ]}
              accessibilityRole="button">
              <Text style={styles.dangerLabel}>{t('folder.delete')}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <ActionSheet
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        actions={folderActions}
      />

      <ActionSheet
        visible={confirmFolderDelete}
        onClose={() => setConfirmFolderDelete(false)}
        title={t('folder.deleteFolderTitle', { name })}
        body={t('folder.deleteFolderBody')}
        actions={[
          {
            label: t('folder.deleteFolderConfirm'),
            tone: 'danger',
            onPress: onDeleteFolder,
          },
        ]}
      />

      <ActionSheet
        visible={confirmItemDelete}
        onClose={() => setConfirmItemDelete(false)}
        title={t('folder.deleteTitle', { count: String(selected.length) })}
        body={t('folder.deleteBody')}
        actions={[
          {
            label: t('folder.deleteConfirm'),
            tone: 'danger',
            onPress: onDeleteItems,
          },
        ]}
      />

      {/*
        Centred, not a bottom sheet. The keyboard opens straight away for the
        name field, and at the bottom of the screen it covered the field and
        the button both.
      */}
      <Modal
        visible={renaming}
        animationType="fade"
        transparent
        onRequestClose={() => setRenaming(false)}>
        <Pressable
          style={styles.dialogScrim}
          onPress={() => setRenaming(false)}
          accessibilityRole="button"
          accessibilityLabel={t('common.cancel')}>
          {/* Taps inside the dialog stop here instead of closing it. */}
          <Pressable style={styles.dialog} onPress={() => {}}>
            <Text style={styles.sheetTitle}>{t('folder.rename')}</Text>
            <TextInput
              value={draftName}
              onChangeText={setDraftName}
              style={styles.input}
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
                styles.action,
                draftName.trim().length === 0 && styles.actionDisabled,
              ]}
              accessibilityRole="button">
              <Text style={styles.actionLabel}>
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
    backgroundColor: colors.background,
  },
  header: {
    paddingBottom: spacing.md,
  },
  whereCard: {
    marginHorizontal: 20,
    marginBottom: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.card,
  },
  whereText: {
    color: colors.textSecondary,
    fontSize: fontSize.label,
    lineHeight: 20,
  },
  childRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  childFiller: {
    flex: 1,
  },
  headerButton: {
    minWidth: MIN_TOUCH,
    height: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  icon: {
    color: colors.textPrimary,
    fontSize: 30,
    lineHeight: 34,
  },
  /** On, so the mode can be read off the header without opening anything. */
  iconOn: {
    color: colors.accent,
  },
  cancel: {
    color: colors.accent,
    fontSize: fontSize.body,
    fontWeight: '500',
  },
  meta: {
    paddingTop: spacing.xs,
    paddingHorizontal: 20,
    color: colors.textSecondary,
    fontSize: fontSize.label,
    lineHeight: 18,
  },
  emptyCard: {
    margin: 20,
    padding: spacing.lg,
    borderRadius: 14,
    backgroundColor: colors.card,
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
    gap: spacing.sm,
  },
  action: {
    height: 48,
    borderRadius: radius.button,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionDisabled: {
    opacity: 0.4,
  },
  actionLabel: {
    color: colors.onAccent,
    fontSize: 16,
    fontWeight: '600',
  },
  secondary: {
    flex: 1,
    height: MIN_TOUCH,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryLabel: {
    color: colors.textPrimary,
    fontSize: fontSize.body,
    fontWeight: '500',
  },
  dangerLabel: {
    color: colors.danger,
    fontSize: fontSize.body,
    fontWeight: '500',
  },
  dialogScrim: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    backgroundColor: 'rgba(0,0,0,0.62)',
  },
  dialog: {
    padding: spacing.lg,
    gap: spacing.md,
    borderRadius: radius.card,
    backgroundColor: colors.card,
  },
  sheetTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '600',
  },
  input: {
    height: MIN_TOUCH + 4,
    paddingHorizontal: spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.background,
    color: colors.textPrimary,
    fontSize: fontSize.body,
  },
});
