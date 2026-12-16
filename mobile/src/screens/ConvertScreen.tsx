import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useI18n } from '../i18n/I18nProvider';
import {
  cancelConversion,
  convertToMp4,
  type ConvertOutcome,
} from '../services/convertToMp4';
import { colors, fontSize, radius, spacing } from '../theme';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'ConvertToMp4'>;

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
  }
  return `${Math.max(0, Math.round(bytes / 1024 / 1024))} MB`;
}

/**
 * Converts one video to an mp4 copy and says how it went.
 *
 * The run starts once, when the screen opens, and stops if the screen is left:
 * a conversion nobody can see and cannot stop is not one to leave running.
 * Leaving removes the unfinished file; the original was never involved.
 */
export function ConvertScreen({ route, navigation }: Props) {
  const { assetId, title } = route.params;
  const { t } = useI18n();
  const [written, setWritten] = useState(0);
  const [expected, setExpected] = useState(0);
  const [outcome, setOutcome] = useState<ConvertOutcome | null>(null);
  const [stopping, setStopping] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    convertToMp4(assetId, (w, e) => {
      setWritten(w);
      setExpected(e);
    })
      .then(setOutcome)
      .catch(() => setOutcome({ status: 'failed', reason: 'error' }));

    return () => {
      cancelConversion();
    };
  }, [assetId]);

  const onStop = useCallback(() => {
    setStopping(true);
    cancelConversion();
  }, []);

  const ratio = expected > 0 ? Math.min(1, written / expected) : 0;

  let message: string | null = null;
  if (outcome?.status === 'done') message = t('convert.done');
  if (outcome?.status === 'cancelled') message = t('convert.cancelled');
  if (outcome?.status === 'failed') {
    const key = {
      space: 'convert.failedSpace',
      unavailable: 'convert.failedUnavailable',
      'too-small': 'convert.failedTooSmall',
      'no-length': 'convert.failedNoLength',
      'no-config': 'convert.failedNoConfig',
      error: 'convert.failedError',
    }[outcome.reason] as Parameters<typeof t>[0];
    message = t(key) + (outcome.detail ? `\n${outcome.detail}` : '');
  }

  return (
    <View style={styles.root}>
      <Text style={styles.title}>
        {outcome ? t('convert.finishedTitle') : t('convert.title')}
      </Text>
      <Text style={styles.name} numberOfLines={2}>
        {title}
      </Text>

      {outcome === null ? (
        <View style={styles.card}>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.round(ratio * 100)}%` }]} />
          </View>
          <Text style={styles.bytes}>
            {expected > 0
              ? `${formatBytes(written)} / ${formatBytes(expected)}`
              : t('convert.starting')}
          </Text>
          <Text style={styles.hint}>{t('convert.keepOpen')}</Text>
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.message}>{message}</Text>
          {outcome.status === 'done' ? (
            <Text style={styles.hint}>{t('convert.originalKept')}</Text>
          ) : null}
        </View>
      )}

      <Pressable
        onPress={outcome ? navigation.goBack : onStop}
        disabled={stopping && !outcome}
        style={[styles.button, stopping && !outcome && styles.buttonDim]}
        accessibilityRole="button">
        <Text style={styles.buttonLabel}>
          {outcome
            ? t('common.done')
            : stopping
              ? t('convert.stopping')
              : t('convert.stop')}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, padding: 20 },
  title: {
    color: colors.textPrimary,
    fontSize: fontSize.display,
    lineHeight: 34,
    fontWeight: '700',
  },
  name: {
    marginTop: spacing.xs,
    color: colors.textSecondary,
    fontSize: fontSize.label,
    lineHeight: 18,
  },
  card: {
    marginTop: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.card,
    backgroundColor: colors.card,
  },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.border },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.accent },
  bytes: {
    marginTop: 10,
    color: colors.textPrimary,
    fontSize: fontSize.body,
    fontWeight: '600',
  },
  hint: {
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: fontSize.label,
    lineHeight: 18,
  },
  message: {
    color: colors.textPrimary,
    fontSize: fontSize.body,
    lineHeight: 22,
  },
  button: {
    marginTop: spacing.lg,
    height: 48,
    borderRadius: radius.card,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
  buttonDim: { opacity: 0.5 },
  buttonLabel: {
    color: colors.textPrimary,
    fontSize: fontSize.body,
    fontWeight: '600',
  },
});
