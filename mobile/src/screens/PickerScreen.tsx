import React from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ScreenScaffold } from '../components/ScreenScaffold';
import { useI18n } from '../i18n/I18nProvider';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function PickerScreen() {
  const navigation = useNavigation<Nav>();
  const { t, tl } = useI18n();

  return (
    <ScreenScaffold
      title={t('picker.title')}
      description={t('picker.desc')}
      todo={tl('picker.todo')}
      actions={[
        {
          label: t('picker.startImport'),
          tone: 'accent',
          onPress: () =>
            navigation.navigate('Importing', {
              assetIds: ['demo-1', 'demo-2', 'demo-3'],
              targetFolderId: null,
              deleteOriginals: true,
            }),
        },
      ]}
    />
  );
}
