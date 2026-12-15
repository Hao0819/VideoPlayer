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

  const moveTo = useCallback(
    (folderId: string | null) => {
      if (busy) return;
      setBusy(true);
      setFailed(false);
      moveAssets(assetIds, folderId)
        .then(() => navigation.goBack())
        .catch(() => {
          // The sheet stays open on failure: closing it would look like the
          // move went through.
          setFailed(true);
          setBusy(false);
        });
    },
    [assetIds, busy, navigation],
  );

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
          onPress={() => moveTo(null)}
          disabled={busy}
          style={styles.row}
          accessibilityRole="button">
          <Text style={styles.rowLabel}>{t('library.uncategorised')}</Text>
        </Pressable>
      ) : null}

      {folders.map(folder => (
        <Pressable
          key={folder.id}
          onPress={() => moveTo(folder.id)}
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
