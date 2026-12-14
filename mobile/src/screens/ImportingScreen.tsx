import React from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScreenScaffold } from '../components/ScreenScaffold';
import { useI18n } from '../i18n/I18nProvider';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Importing'>;

export function ImportingScreen({ route, navigation }: Props) {
  const { t, tl } = useI18n();

  return (
    <ScreenScaffold
      bottomInset
      title={t('importing.title')}
      description={t('importing.desc')}
      params={route.params}
      todo={tl('importing.todo')}
      actions={[
        {
          label: t('importing.done'),
          tone: 'accent',
          onPress: () => navigation.popTo('Tabs', { screen: 'Library' }),
        },
      ]}
    />
  );
}
