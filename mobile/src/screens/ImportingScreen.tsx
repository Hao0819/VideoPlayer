import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useI18n } from '../i18n/I18nProvider';
import {
  importMedia,
  type ImportItemReport,
  type ImportOutcome,
  type ImportReport,
} from '../services/importMedia';
import { discardUnpacked, unpackArchives } from '../services/zipImport';
import type { MediaItem } from '../services/mediaLibrary';
import { SHARE_NO_FILE } from '../services/sharedMedia';
import { ActionSheet } from '../components/ActionSheet';
import { UNCATEGORISED_ID } from '../services/library';
import { colors, fontSize, radius, spacing } from '../theme';
import { formatBytes } from '../format';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Importing'>;

/** Bytes as a short human figure. */
/**
 * 6 Import in progress.
 *
 * Runs the copy / verify / delete pipeline and reports it. The run starts once
 * and is tied to this screen being mounted, so the effect deliberately has no
 * dependency on the params: re-running it would copy everything twice.
 *
 * Per-item percentages are not shown, because there are none to show --
 * copyFile reports nothing while a file is in flight. Each row states which
 * step it is on instead. The bar at the top counts finished items, which is a
 * real measure.
 */
/**
 * What to tell the person when one file did not come across. The service
 * records the raw reason (an error message from the file system, or its own
 * short note); these are the ones that happen in practice. Anything not
 * recognised is shown as it is, which is ugly but never wrong.
 */
function friendlyError(
  raw: string,
  t: ReturnType<typeof useI18n>['t'],
): string {
  if (/ENOENT|No such file/i.test(raw)) return t('importing.errorMissing');
  if (/ENOSPC|No space left/i.test(raw)) return t('importing.errorNoSpace');
  if (raw === 'empty') return t('importing.errorEmpty');
  if (/^size \d+ != \d+/.test(raw)) return t('importing.errorSize');
  return raw;
}

export function ImportingScreen({ route, navigation }: Props) {
  const insets = useSafeAreaInsets();
  const {
    items: shared,
    archives,
    rejected,
    targetFolderId,
    deleteOriginals,
  } = route.params;
  const { t } = useI18n();

  // Said when part or all of a share was not something this can import. Built
  // once from the route, since what was refused does not change.
  const refusedNote =
    rejected === undefined || rejected.length === 0
      ? null
      : rejected.includes(SHARE_NO_FILE)
        ? // The share reached the app but held no file. Nothing was refused
          // for being the wrong kind, so listing a type would be a lie.
          t('importing.shareNoFile')
        : t('importing.shareRejected', {
            count: String(rejected.length),
            types: [...new Set(rejected)].join(', '),
          });

  // What is being imported. Shared archives add to this once they have been
  // unpacked, which is why it is state rather than the param straight through.
  const [items, setItems] = useState<MediaItem[]>(shared);
  const [unpacking, setUnpacking] = useState((archives?.length ?? 0) > 0);
  const [archiveNote, setArchiveNote] = useState<string | null>(refusedNote);

  // Whether stop has been pressed. State, not only the ref below: the ref is
  // what the import reads between files, but changing a ref redraws nothing,
  // so a button that read it showed no sign it had been pressed until the
  // file in flight finished -- which for a large video is a long wait that
  // looked exactly like a button that did nothing.
  const [stopping, setStopping] = useState(false);

  const [report, setReport] = useState<ImportReport>({
    items: shared.map(item => ({
      uri: item.uri,
      fileName: item.filename,
      size: item.size,
      stage: 'waiting' as const,
    })),
    current: 0,
    phase: 'copy',
  });
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);

  // Read inside the pipeline between items; a ref so flipping it does not
  // restart the effect that owns the run.
  const stopRequested = useRef(false);

  /**
   * Whether an archive's own folders become folders here, decided before
   * anything starts.
   *
   * Asked rather than assumed. Building them is right for an archive that
   * whoever made it had filed, and wrong for one that is simply a bag of
   * pictures -- and since every archive made a folder, nothing out of one
   * could land in Uncategorised any more, which took away the only choice
   * there used to be.
   *
   * Null means the question is still up. A run with no archive in it never
   * asks: there is no structure to build and nothing to decide.
   */
  const [useStructure, setUseStructure] = useState<boolean | null>(
    (archives?.length ?? 0) === 0 ? false : null,
  );

  useEffect(() => {
    // Nothing starts until the question above has been answered.
    if (useStructure === null) return;

    let mounted = true;

    const run = async () => {
      let all = shared;
      let unpackedDir: string | null = null;

      // A share where nothing was usable. There is nothing to run, and
      // reporting an empty import as though it had been attempted would hide
      // that the files were turned away.
      if (shared.length === 0 && (archives?.length ?? 0) === 0) {
        setUnpacking(false);
        setOutcome({
          imported: 0,
          assetIds: [],
          foldersMade: 0,
          failed: 0,
          cancelled: false,
          originalsDeleted: false,
        });
        return;
      }

      if (archives !== undefined && archives.length > 0) {
        const unpacked = await unpackArchives(archives);
        unpackedDir = unpacked.dir;
        all = [...shared, ...unpacked.items];

        if (!mounted) {
          await discardUnpacked(unpackedDir);
          return;
        }

        // Unpacking cannot be interrupted, so a stop pressed during it is
        // honoured here, before anything is copied.
        if (stopRequested.current) {
          await discardUnpacked(unpackedDir);
          setUnpacking(false);
          setOutcome({
            imported: 0,
            assetIds: [],
            foldersMade: 0,
            failed: 0,
            cancelled: true,
            originalsDeleted: false,
          });
          return;
        }

        // Everything in one place, as asked: the folders the archive was
        // filed in are dropped, and the lot goes to the destination -- which
        // for a share is Uncategorised.
        if (!useStructure) {
          all = all.map(item =>
            item.folderPath === undefined
              ? item
              : { ...item, folderPath: undefined },
          );
        }

        setItems(all);
        setReport({
          items: all.map(item => ({
            uri: item.uri,
            fileName: item.filename,
            size: item.size,
            stage: 'waiting' as const,
          })),
          current: 0,
          phase: 'copy',
        });
        setUnpacking(false);

        // An archive that gave nothing is reported as that, not as an empty
        // import. Everything failing is the shape an encrypted one takes,
        // which java.util.zip cannot read and will not say so itself.
        //
        // Running out of room is said first and on its own. It is the only
        // one of these the user can act on, and the counts underneath it
        // would be a tally of how far it got rather than of what the archive
        // held -- true, and beside the point.
        const zipNote = unpacked.outOfSpace
          ? t('importing.zipOutOfSpace')
          : unpacked.items.length === 0
            ? t(
                unpacked.failed > 0
                  ? 'importing.zipUnreadable'
                  : 'importing.zipNoMedia',
              )
            : unpacked.skipped > 0 || unpacked.failed > 0
              ? t('importing.zipSkipped', {
                  skipped: String(unpacked.skipped),
                  failed: String(unpacked.failed),
                })
              : null;
        setArchiveNote(
          [refusedNote, zipNote].filter(note => note !== null).join('\n') ||
            null,
        );

        if (all.length === 0) {
          await discardUnpacked(unpackedDir);
          setOutcome({
            imported: 0,
            assetIds: [],
            foldersMade: 0,
            failed: 0,
            cancelled: false,
            originalsDeleted: false,
          });
          return;
        }
      }

      const result = await importMedia({
        items: all,
        targetFolderId,
        deleteOriginals,
        shouldStop: () => stopRequested.current,
        onProgress: next => {
          if (mounted) setReport(next);
        },
      });

      // The copies are in storage and have rows of their own now, so what was
      // unpacked is waste. Cleared whether or not this screen is still up.
      await discardUnpacked(unpackedDir);
      if (mounted) setOutcome(result);
    };

    run().catch(() => {
      if (mounted) {
        setUnpacking(false);
        setOutcome({
          imported: 0,
          assetIds: [],
          foldersMade: 0,
          failed: shared.length,
          cancelled: false,
          originalsDeleted: false,
        });
      }
    });

    return () => {
      mounted = false;

      // Leaving the screen stops the run after the file in flight. Without
      // this it carried on with nobody watching and then asked to delete the
      // originals, which is a system dialog -- so it appeared over whatever
      // screen the user had moved to, about an import they had walked away
      // from. What was already copied and recorded stays.
      stopRequested.current = true;
    };
    // Runs once the question is answered, and only once: the params are
    // fixed for this screen, and useStructure never goes back to null.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useStructure]);

  const done = report.items.filter(
    item => item.stage === 'done' || item.stage === 'failed',
  ).length;
  const totalBytes = items.reduce(
    (sum, item) => sum + (item.size ?? 0),
    0,
  );
  const progress = items.length > 0 ? done / items.length : 0;

  const onCancel = useCallback(() => {
    if (stopRequested.current) return;
    stopRequested.current = true;
    setStopping(true);
  }, []);

  const renderRow = useCallback(
    ({ item, index }: ListRenderItemInfo<ImportItemReport>) => {
      const source = items[index];
      const right =
        item.stage === 'done'
          ? t('importing.stageDone')
          : item.stage === 'failed'
            ? t('importing.stageFailed')
            : item.stage === 'copying'
              ? t('importing.stageCopying')
              : item.stage === 'verifying'
                ? t('importing.stageVerifying')
                : t('importing.stageWaiting');

      return (
        <View style={styles.row}>
          {source ? (
            <Image source={{ uri: source.uri }} style={styles.rowThumb} />
          ) : (
            <View style={styles.rowThumb} />
          )}
          <View style={styles.rowText}>
            <Text style={styles.rowName} numberOfLines={1}>
              {item.fileName}
            </Text>
            <Text style={styles.rowMeta}>
              {item.stage === 'failed' && item.error
                ? friendlyError(item.error, t)
                : item.size !== undefined
                  ? formatBytes(item.size)
                  : ''}
            </Text>
          </View>
          <Text
            style={[
              styles.rowRight,
              item.stage === 'done' && styles.rowDone,
              item.stage === 'failed' && styles.rowFailed,
            ]}>
            {right}
          </Text>
        </View>
      );
    },
    [items, t],
  );

  const header = (
    <View>
      <View style={styles.titleBlock}>
        <Text style={styles.title}>
          {outcome ? t('importing.finishedTitle') : t('importing.title')}
        </Text>
        <Text style={styles.subtitle}>
          {unpacking ? t('importing.unpacking') : t('importing.keepForeground')}
        </Text>
      </View>

      <View style={styles.card}>
        <View style={styles.cardTop}>
          <Text style={styles.cardCount}>
            {t('importing.progressCount', {
              done: String(done),
              total: String(items.length),
            })}
          </Text>
          {totalBytes > 0 ? (
            <Text style={styles.cardBytes}>{formatBytes(totalBytes)}</Text>
          ) : null}
        </View>
        <View style={styles.track}>
          <View style={[styles.trackFill, { width: `${progress * 100}%` }]} />
        </View>
        <View style={styles.steps}>
          <Text
            style={[
              styles.step,
              report.phase === 'copy' && styles.stepActive,
            ]}>
            {t('importing.stepCopy')}
          </Text>
          <Text
            style={[
              styles.step,
              report.phase === 'delete' && styles.stepActive,
            ]}>
            {t('importing.stepDelete')}
          </Text>
        </View>
      </View>
    </View>
  );

  const footer = (
    <View>
      <View style={styles.notice}>
        <Text style={styles.noticeText}>
          {outcome
            ? t(
                outcome.cancelled
                  ? 'importing.resultCancelled'
                  : outcome.deleteNote === 'declined'
                    ? 'importing.resultDeclined'
                    : outcome.deleteNote === 'unsupported'
                      ? 'importing.resultUnsupported'
                      : outcome.originalsDeleted
                        ? 'importing.resultDeleted'
                        : 'importing.resultKept',
                {
                  imported: String(outcome.imported),
                  failed: String(outcome.failed),
                },
              )
            : t('importing.deleteNotice')}
        </Text>
        {archiveNote !== null ? (
          <Text style={[styles.noticeText, styles.noticeArchive]}>
            {archiveNote}
          </Text>
        ) : null}
      </View>

      <ActionSheet
        visible={useStructure === null}
        title={t('importing.filingTitle')}
        body={t('importing.filingBody')}
        actions={[
          {
            label: t('importing.filingStructure'),
            onPress: () => setUseStructure(true),
          },
          {
            label: t('importing.filingFlat'),
            onPress: () => setUseStructure(false),
          },
        ]}
        // Backing out of the question would leave the screen sitting on a
        // run that never starts, so it closes by being answered.
        onClose={() => setUseStructure(true)}
      />

      {stopping && !outcome ? (
        <Text style={styles.stoppingHint}>{t('importing.stoppingHint')}</Text>
      ) : null}

      {/*
        Filing what just came in, offered here and not before the run.

        Choosing the folder first would read better and cannot be done: the
        import starts the moment this screen appears, and a share arrives with
        no chance to ask anything at all. Waiting until it is over also means
        the choice is made knowing how much actually got in.

        It is the ordinary move sheet, so "a new folder" is already one of the
        answers, and so is copying rather than moving.
      */}
      {/*
        Not offered when the run made folders: an archive with folders in it
        has filed itself already, and putting the lot in one folder is
        exactly the undoing of that.
      */}
      {outcome !== null &&
      outcome.assetIds.length > 0 &&
      outcome.foldersMade === 0 ? (
        <Pressable
          onPress={() =>
            navigation.navigate('MoveTo', {
              assetIds: [...outcome.assetIds],
              fromFolderId: targetFolderId ?? UNCATEGORISED_ID,
            })
          }
          style={[styles.button, styles.buttonFile]}
          accessibilityRole="button">
          <Text style={styles.buttonFileLabel}>
            {t('importing.fileThese', {
              count: String(outcome.assetIds.length),
            })}
          </Text>
        </Pressable>
      ) : null}

      <Pressable
        onPress={outcome ? navigation.goBack : onCancel}
        disabled={stopping && !outcome}
        style={[
          styles.button,
          outcome ? styles.buttonDone : styles.buttonCancel,
          stopping && !outcome && styles.buttonStopping,
        ]}
        accessibilityRole="button"
        accessibilityState={{ disabled: stopping && !outcome }}>
        <Text style={outcome ? styles.buttonDoneLabel : styles.buttonCancelLabel}>
          {outcome
            ? t('common.done')
            : stopping
              ? t('importing.stopping')
              : t('importing.cancel')}
        </Text>
      </Pressable>
    </View>
  );

  /*
    The list is the page, with the rest as its header and footer.

    It used to be a FlatList inside a ScrollView, scrolling turned off and
    no height of its own. A list works out which rows to keep mounted from
    the window it can see; given unbounded height inside a scroller there is
    no window, so it kept every row -- and every row holds an <Image> of the
    file. Three hundred files meant three hundred pictures decoded at once,
    redrawn on every progress report. The work grew with the square of the
    number of files, which is why a zip of many small images crawled while
    one large video did not.

    No getItemLayout, though every row is the same height. Its offsets are
    counted from the start of the content and the scroll position is not,
    so with a header as tall as this one the window it works out is off by
    that much. Measuring instead costs one layout per row, and only for the
    rows on screen, which is the thing being fixed.
  */
  return (
    <FlatList
      // No top inset: this screen is pushed with the stack header, which
      // already sits below the status bar. Adding one here counted it twice.
      style={styles.root}
      contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}
      data={report.items as ImportItemReport[]}
      keyExtractor={item => item.uri}
      renderItem={renderRow}
      ListHeaderComponent={header}
      ListFooterComponent={footer}
    />
  );
}

/** Every row of the progress list is this tall. */
const ROW_HEIGHT = 60;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  titleBlock: {
    paddingTop: spacing.lg,
    paddingHorizontal: 20,
  },
  title: {
    color: colors.textPrimary,
    fontSize: fontSize.display,
    lineHeight: 34,
    fontWeight: '700',
  },
  subtitle: {
    marginTop: spacing.xs,
    color: colors.textSecondary,
    fontSize: fontSize.label,
    lineHeight: 18,
  },
  card: {
    margin: spacing.lg,
    marginHorizontal: 20,
    padding: spacing.lg,
    borderRadius: radius.card,
    backgroundColor: colors.card,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  cardCount: {
    color: colors.textPrimary,
    fontSize: fontSize.body,
    fontWeight: '600',
  },
  cardBytes: {
    color: colors.textSecondary,
    fontSize: fontSize.label,
  },
  track: {
    marginTop: 10,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.border,
  },
  trackFill: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.accent,
  },
  steps: {
    marginTop: 14,
    flexDirection: 'row',
    gap: spacing.lg,
  },
  step: {
    color: colors.textSecondary,
    fontSize: fontSize.meta,
  },
  stepActive: {
    color: colors.accent,
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    // Fixed, not a minimum, so every row measures the same and the list can
    // place the ones below it without a second pass. Nothing in a row wraps:
    // the name is one line and the stage is a word.
    height: ROW_HEIGHT,
    // Was on the list itself, which is now the whole page.
    marginHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#1E2229',
  },
  rowThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: colors.card,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
  },
  rowName: {
    color: colors.textPrimary,
    fontSize: fontSize.chip,
    fontWeight: '500',
  },
  rowMeta: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: fontSize.meta,
    lineHeight: 16,
  },
  rowRight: {
    color: colors.textSecondary,
    fontSize: fontSize.label,
    fontWeight: '500',
  },
  rowDone: {
    color: colors.accent,
  },
  rowFailed: {
    color: colors.danger,
  },
  notice: {
    margin: spacing.lg,
    marginHorizontal: 20,
    padding: spacing.md,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.card,
  },
  noticeText: {
    color: colors.textSecondary,
    fontSize: fontSize.label,
    lineHeight: 20,
  },
  noticeArchive: {
    marginTop: spacing.sm,
    color: colors.textPrimary,
  },
  button: {
    marginHorizontal: 20,
    height: 48,
    borderRadius: radius.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonCancel: {
    borderWidth: 1,
    borderColor: colors.border,
  },
  buttonStopping: {
    opacity: 0.5,
  },
  stoppingHint: {
    marginBottom: spacing.sm,
    textAlign: 'center',
    color: colors.textSecondary,
    fontSize: fontSize.meta,
  },
  buttonCancelLabel: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '500',
  },
  buttonDone: {
    backgroundColor: colors.accent,
  },
  buttonFile: {
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  buttonFileLabel: {
    color: colors.accent,
    fontSize: 16,
    fontWeight: '600',
  },
  buttonDoneLabel: {
    color: colors.onAccent,
    fontSize: 16,
    fontWeight: '600',
  },
});
