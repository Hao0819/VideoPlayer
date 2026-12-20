import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useI18n } from '../i18n/I18nProvider';
import { createFolder } from '../db';
import { colors, fontSize, radius, spacing } from '../theme';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'NewFolder'>;

/** Keep a name from being pure whitespace or longer than a card can show. */
const MAX_NAME_LENGTH = 60;

/**
 * 2 New folder, as a bottom sheet.
 *
 * The first screen that writes to the database. A folder is only a label, so
 * creating one touches nothing on disk -- which is also why it is safe to
 * create one before a single file has been imported.
 *
 * The cover picker the design shows is rendered but disabled: choosing a cover
 * means choosing from imported photos, and until the import flow exists there
 * are none. It says so rather than opening an empty picker.
 */
export function NewFolderScreen({ route, navigation }: Props) {
  /**
   * Which folder the new one goes in, or undefined for the top level. The
   * folder screen passes its own id; the library and the move sheet pass
   * nothing, so a folder made from either lands at the top.
   */
  const parentId = route.params?.parentId;
  const insets = useSafeAreaInsets();
  const { t } = useI18n();

  const [name, setName] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const trimmed = name.trim();
  const canCreate = trimmed.length > 0 && !saving;

  const onCreate = useCallback(() => {
    if (!canCreate) return;
    setSaving(true);
    setFailed(false);

    createFolder({ name: trimmed, isPrivate, parentId })
      .then(() => {
        // The library re-reads when it regains focus, so there is nothing to
        // hand back: going away is the whole of it.
        navigation.goBack();
      })
      .catch(() => {
        // Stay on the sheet. Closing it would throw away what was typed and
        // leave the user guessing whether the folder exists.
        setFailed(true);
        setSaving(false);
      });
  }, [canCreate, trimmed, isPrivate, parentId, navigation]);

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + spacing.xl },
      ]}
      keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>{t('newFolder.title')}</Text>
      {/*
        Where it will go, when that is not the top level. Without this the
        sheet opened from inside a folder looks exactly like the one opened
        from the library, and the two make different folders.
      */}
      {parentId !== undefined ? (
        <Text style={styles.inside}>
          {t('newFolder.inside', { name: route.params?.parentName ?? '' })}
        </Text>
      ) : null}

      <Text style={styles.label}>{t('newFolder.nameLabel')}</Text>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder={t('newFolder.namePlaceholder')}
        placeholderTextColor={colors.textSecondary}
        style={styles.input}
        maxLength={MAX_NAME_LENGTH}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={onCreate}
        accessibilityLabel={t('newFolder.nameLabel')}
      />

      <Text style={styles.label}>{t('newFolder.coverLabel')}</Text>
      <View style={[styles.coverButton, styles.coverDisabled]}>
        <View style={styles.coverIcon}>
          <Text style={styles.coverIconGlyph}>▣</Text>
        </View>
        <View style={styles.coverText}>
          <Text style={styles.coverTitle}>{t('newFolder.coverAction')}</Text>
          <Text style={styles.coverHint}>{t('newFolder.coverUnavailable')}</Text>
        </View>
      </View>

      <View style={styles.privateRow}>
        <View style={styles.privateText}>
          <Text style={styles.privateTitle}>{t('newFolder.privateTitle')}</Text>
          <Text style={styles.privateHint}>{t('newFolder.privateHint')}</Text>
        </View>
        <Switch
          value={isPrivate}
          onValueChange={setIsPrivate}
          trackColor={{ false: colors.border, true: colors.accent }}
          thumbColor="#FFFFFF"
          accessibilityLabel={t('newFolder.privateTitle')}
        />
      </View>

      {isPrivate ? (
        <Text style={styles.warning}>{t('newFolder.privateNotice')}</Text>
      ) : null}

      {failed ? (
        <Text style={styles.error}>{t('newFolder.errorBody')}</Text>
      ) : null}

      <View style={styles.actions}>
        <Pressable
          onPress={navigation.goBack}
          disabled={saving}
          style={[styles.button, styles.cancel]}
          accessibilityRole="button">
          <Text style={styles.cancelLabel}>{t('common.cancel')}</Text>
        </Pressable>
        <Pressable
          onPress={onCreate}
          disabled={!canCreate}
          style={[styles.button, styles.create, !canCreate && styles.inactive]}
          accessibilityRole="button">
          {saving ? (
            <ActivityIndicator color={colors.onAccent} />
          ) : (
            <Text style={styles.createLabel}>{t('newFolder.create')}</Text>
          )}
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.card,
  },
  content: {
    paddingTop: spacing.md,
    paddingHorizontal: 20,
  },
  inside: {
    marginTop: spacing.xs,
    color: colors.textSecondary,
    fontSize: fontSize.label,
  },
  title: {
    marginBottom: spacing.lg,
    color: colors.textPrimary,
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '600',
  },
  label: {
    marginTop: spacing.lg,
    color: colors.textSecondary,
    fontSize: fontSize.label,
    lineHeight: 18,
  },
  input: {
    marginTop: spacing.sm,
    height: 48,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.background,
    color: colors.textPrimary,
    fontSize: 16,
  },
  coverButton: {
    marginTop: spacing.sm,
    minHeight: 72,
    paddingHorizontal: 14,
    borderRadius: radius.card,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#3A404B',
    backgroundColor: colors.background,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  coverDisabled: {
    opacity: 0.55,
  },
  coverIcon: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverIconGlyph: {
    color: colors.accent,
    fontSize: 20,
  },
  coverText: {
    flex: 1,
    minWidth: 0,
  },
  coverTitle: {
    color: colors.textPrimary,
    fontSize: fontSize.body,
    fontWeight: '600',
  },
  coverHint: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: fontSize.meta,
    lineHeight: 16,
  },
  privateRow: {
    marginTop: spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.lg,
  },
  privateText: {
    flex: 1,
    minWidth: 0,
  },
  privateTitle: {
    color: colors.textPrimary,
    fontSize: fontSize.body,
    fontWeight: '600',
  },
  privateHint: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: fontSize.meta,
    lineHeight: 16,
  },
  warning: {
    marginTop: spacing.md,
    color: colors.textSecondary,
    fontSize: fontSize.meta,
    lineHeight: 18,
  },
  error: {
    marginTop: spacing.md,
    color: colors.danger,
    fontSize: fontSize.label,
    lineHeight: 20,
  },
  actions: {
    marginTop: spacing.xl,
    flexDirection: 'row',
    gap: spacing.md,
  },
  button: {
    flex: 1,
    height: 48,
    borderRadius: radius.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancel: {
    borderWidth: 1,
    borderColor: colors.border,
  },
  cancelLabel: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '500',
  },
  create: {
    backgroundColor: colors.accent,
  },
  inactive: {
    opacity: 0.4,
  },
  createLabel: {
    color: colors.onAccent,
    fontSize: 16,
    fontWeight: '600',
  },
});
