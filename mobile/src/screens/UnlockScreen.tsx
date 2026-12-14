import React from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScreenScaffold } from '../components/ScreenScaffold';
import { useI18n } from '../i18n/I18nProvider';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Unlock'>;

export function UnlockScreen({ route, navigation }: Props) {
  const { folderId, name } = route.params;
  const { t, tl } = useI18n();

  return (
    <ScreenScaffold
      bottomInset
      title={t('unlock.title')}
      description={t('unlock.desc')}
      params={route.params}
      todo={tl('unlock.todo')}
      actions={[
        {
          label: t('unlock.confirm'),
          tone: 'accent',
          onPress: () => navigation.replace('Folder', { folderId, name }),
        },
        {
          label: t('common.cancel'),
          onPress: () => navigation.goBack(),
        },
      ]}
    />
  );
}
