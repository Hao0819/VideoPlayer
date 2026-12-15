import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useI18n } from '../i18n/I18nProvider';
import { listFolders, moveAssets, type Folder } from '../db';
import { ActionSheet, type SheetAction } from '../components/ActionSheet';
import { copyAssets } from '../services/assetActions';
import { UNCATEGORISED_ID } from '../services/library';
import { MIN_TOUCH, colors, fontSize, radius, spacing } from '../theme';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'MoveTo'>;

/**
 * 4 Move to folder.
 *
 * A destination is picked and the move happens at once: there is no confirm
 * button, because picking the folder is the decision and a move is undone by
 * moving back.
 *
 * Creating a folder here reuses the NewFolder sheet rather than growing a
 * second name field. This screen re-reads its list whenever it regains focus,
 * so the new folder is waiting when that sheet closes.
 */
export function MoveToScreen({ route, navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { assetIds, fromFolderId } = route.params;
  const { t } = useI18n();

  const [folders, setFolders] = useState<readonly Folder[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      listFolders()
        .then(next => {
          if (cancelled) return;
          // The folder the items are in is not a destination.
          setFolders(next.filter(folder => folder.id !== fromFolderId));
          setLoading(false);
        })
        .catch(() => {
          if (cancelled) return;
          setFailed(true);
          setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }, [fromFolderId]),
  );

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
      setPending({ id: folderId, name });
    },
    [busy],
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
      <Text style={styles.title}>{t('moveTo.title')}</Text>
      <Text style={styles.subtitle}>
        {t('moveTo.subtitle', { count: String(assetIds.length) })}
      </Text>

      {failed ? <Text style={styles.error}>{t('moveTo.failed')}</Text> : null}

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : null}

      {!loading && fromFolderId !== UNCATEGORISED_ID ? (
        <Pressable
          onPress={() => moveTo(null, t('library.uncategorised'))}
          disabled={busy}
          style={styles.row}
          accessibilityRole="button">
          <Text style={styles.rowLabel}>{t('library.uncategorised')}</Text>
        </Pressable>
      ) : null}

      {folders.map(folder => (
        <Pressable
          key={folder.id}
          onPress={() => moveTo(folder.id, folder.name)}
          disabled={busy}
          style={styles.row}
          accessibilityRole="button">
          <Text style={styles.rowLabel} numberOfLines={1}>
            {folder.name}
          </Text>
        </Pressable>
      ))}

      {!loading && folders.length === 0 && fromFolderId === UNCATEGORISED_ID ? (
        <Text style={styles.empty}>{t('moveTo.noFolders')}</Text>
      ) : null}

      <Pressable
        onPress={() => navigation.navigate('NewFolder')}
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
  row: {
    minHeight: 52,
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#1E2229',
  },
  rowLabel: {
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
