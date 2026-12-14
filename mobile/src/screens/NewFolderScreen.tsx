import React from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScreenScaffold } from '../components/ScreenScaffold';
import { useI18n } from '../i18n/I18nProvider';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'NewFolder'>;

export function NewFolderScreen({ navigation }: Props) {
  const { t, tl } = useI18n();

  return (
    <ScreenScaffold
      bottomInset
      title={t('newFolder.title')}
      description={t('newFolder.desc')}
      todo={tl('newFolder.todo')}
      actions={[
        {
          label: t('newFolder.create'),
          tone: 'accent',
          onPress: () => navigation.goBack(),
        },
        {
          label: t('common.cancel'),
          onPress: () => navigation.goBack(),
        },
      ]}
    />
  );
}
