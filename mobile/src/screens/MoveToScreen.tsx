import React from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScreenScaffold } from '../components/ScreenScaffold';
import { useI18n } from '../i18n/I18nProvider';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'MoveTo'>;

export function MoveToScreen({ route, navigation }: Props) {
  const { t, tl } = useI18n();

  return (
    <ScreenScaffold
      bottomInset
      title={t('moveTo.title')}
      description={t('moveTo.desc')}
      params={route.params}
      todo={tl('moveTo.todo')}
      actions={[
        {
          label: t('moveTo.confirm'),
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
