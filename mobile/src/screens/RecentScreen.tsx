import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ThumbnailGrid } from '../components/ThumbnailGrid';
import { useI18n } from '../i18n/I18nProvider';
import type { RootStackParamList } from '../navigation/types';
import { loadRecent, UNCATEGORISED_ID } from '../services/library';
import type { MediaItem } from '../services/mediaLibrary';
import { colors, fontSize, spacing } from '../theme';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * Everything imported lately, newest first.
 *
 * Its own screen rather than a strip on the library, which put the last few
 * pictures on the front page whether or not anyone had asked to see them.
 * Reached from Settings, so looking at them is a decision.
 *
 * Nothing in a locked folder appears here: the query behind it excludes them,
 * the same way the library counts do.
 */
export function RecentScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();

  const [items, setItems] = useState<readonly MediaItem[]>([]);

  useEffect(() => {
    navigation.setOptions({
      headerTitle: t('recent.title'),
      headerTitleAlign: 'center',
    });
  }, [navigation, t]);

  // Read again on every visit. A thumbnail or a length filled in since last
  // time should show, and an item deleted elsewhere should not.
  useFocusEffect(
    useCallback(() => {
      let live = true;
      loadRecent()
        .then(found => {
          if (live) setItems(found);
        })
        .catch(() => {
          if (live) setItems([]);
        });
      return () => {
        live = false;
      };
    }, []),
  );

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

  return (
    <ThumbnailGrid
      items={items}
      onPressItem={openItem}
      bottomInset={insets.bottom + spacing.xl}
      empty={
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>{t('recent.empty')}</Text>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  empty: {
    padding: spacing.xl,
    alignItems: 'center',
  },
  emptyTitle: {
    color: colors.textSecondary,
    fontSize: fontSize.body,
  },
});
