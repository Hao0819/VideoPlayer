import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useI18n } from '../i18n/I18nProvider';
import { authenticate, lockStatus } from '../services/biometric';
import { MIN_TOUCH, colors, fontSize, radius, spacing } from '../theme';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Unlock'>;

/**
 * 8 The gate on a private folder.
 *
 * Android's own prompt does the asking, so no fingerprint or face data comes
 * near this app and there is no passcode of ours to store. It is told yes or
 * no, and that is all this screen acts on.
 *
 * replace rather than navigate on the way in: the folder takes this screen's
 * place, so going back from the folder returns to the library rather than to
 * a lock the user has just passed.
 */
export function UnlockScreen({ route, navigation }: Props) {
  const { folderId, name } = route.params;
  const insets = useSafeAreaInsets();
  const { t } = useI18n();

  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  // The prompt is asked for once on arrival. Without this guard React's
  // double-invoked effects in development ask twice, and the second prompt
  // replaces the first one mid-answer.
  const started = useRef(false);

  const open = useCallback(() => {
    navigation.replace('Folder', { folderId, name, locked: true });
  }, [folderId, name, navigation]);

  /**
   * A way in when the phone has nothing left to check against.
   *
   * Removing the screen lock leaves BiometricManager with no credential and
   * no sensor to offer, and "Remove the lock" lives inside the folder. With
   * only Back on this screen the folder would be shut for good, and the only
   * way to the files would be reinstalling the app, which deletes them all.
   *
   * Letting it open gives away less than it looks. Taking a phone's screen
   * lock off means already being past it, so nothing that was still being
   * guarded is lost -- whereas stranding the files is permanent.
   */
  const ask = useCallback(async () => {
    if (asking) return;
    setAsking(true);
    setProblem(null);

    if ((await lockStatus()) !== 'ok') {
      setUnavailable(true);
      setAsking(false);
      return;
    }

    const outcome = await authenticate(
      t('unlock.promptTitle'),
      t('unlock.promptSubtitle', { name }),
      t('common.cancel'),
    );
    setAsking(false);

    if (outcome === 'ok') {
      navigation.replace('Folder', { folderId, name, locked: true });
      return;
    }

    // 'interrupted' says the system withdrew the prompt because the app
    // stopped, which is what the device-credential screen does on its way
    // up. Calling that a failed check would accuse the user of something
    // they did not do, so the screen just waits, unchanged.
    setProblem(
      outcome === 'interrupted'
        ? null
        : outcome === 'refused'
          ? t('unlock.refused')
          : outcome === 'lockout'
            ? t('unlock.lockout')
            : t('unlock.failedCode', { code: String(outcome.failed) }),
    );
  }, [asking, folderId, name, navigation, t]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    ask().catch(() => setProblem(t('unlock.refused')));
    // Once, on arrival. ask changes with the state it sets, and depending on
    // it here would re-ask the moment the first answer came back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={[styles.root, { paddingBottom: insets.bottom + spacing.xl }]}>
      <View style={styles.middle}>
        <View style={styles.lock}>
          <View style={styles.lockBody} />
          <View style={styles.lockShackle} />
        </View>

        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.body}>
          {unavailable
            ? t('unlock.unavailable')
            : (problem ?? t('unlock.desc'))}
        </Text>
      </View>

      {unavailable ? (
        <Pressable
          onPress={open}
          style={styles.action}
          accessibilityRole="button">
          <Text style={styles.actionLabel}>{t('unlock.openAnyway')}</Text>
        </Pressable>
      ) : (
        <Pressable
          onPress={ask}
          disabled={asking}
          style={[styles.action, asking && styles.actionDisabled]}
          accessibilityRole="button">
          <Text style={styles.actionLabel}>{t('unlock.confirm')}</Text>
        </Pressable>
      )}

      <Pressable
        onPress={navigation.goBack}
        style={styles.secondary}
        accessibilityRole="button">
        <Text style={styles.secondaryLabel}>{t('common.back')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingHorizontal: 20,
    backgroundColor: colors.background,
  },
  middle: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  lock: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginBottom: spacing.md,
  },
  lockBody: {
    width: 36,
    height: 28,
    borderRadius: 6,
    backgroundColor: colors.accent,
  },
  lockShackle: {
    position: 'absolute',
    top: 6,
    width: 22,
    height: 22,
    borderWidth: 4,
    borderBottomWidth: 0,
    borderTopLeftRadius: 11,
    borderTopRightRadius: 11,
    borderColor: colors.accent,
  },
  name: {
    color: colors.textPrimary,
    fontSize: fontSize.title,
    fontWeight: '700',
  },
  body: {
    color: colors.textSecondary,
    fontSize: fontSize.label,
    lineHeight: 20,
    textAlign: 'center',
  },
  action: {
    minHeight: MIN_TOUCH,
    borderRadius: radius.button,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionDisabled: {
    opacity: 0.5,
  },
  actionLabel: {
    color: colors.onAccent,
    fontSize: fontSize.body,
    fontWeight: '700',
  },
  secondary: {
    marginTop: spacing.sm,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryLabel: {
    color: colors.textSecondary,
    fontSize: fontSize.body,
  },
});
