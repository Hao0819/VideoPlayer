import React from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ScreenScaffold } from '../components/ScreenScaffold';
import { useI18n } from '../i18n/I18nProvider';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function LibraryScreen() {
  const navigation = useNavigation<Nav>();
  const { t, tl } = useI18n();

  return (
    <ScreenScaffold
      title={t('library.title')}
      description={t('library.desc')}
      todo={tl('library.todo')}
      actions={[
        {
          label: t('library.newFolder'),
          tone: 'accent',
          onPress: () => navigation.navigate('NewFolder'),
        },
        {
          label: t('library.openUncategorized'),
          onPress: () =>
            navigation.navigate('Folder', {
              folderId: 'uncategorized',
              name: t('library.uncategorizedName'),
            }),
        },
        {
          label: t('library.openPrivate'),
          onPress: () =>
            navigation.navigate('Unlock', {
              folderId: 'private-demo',
              name: t('library.privateName'),
            }),
        },
      ]}
    />
  );
}
