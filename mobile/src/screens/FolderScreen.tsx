import React from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScreenScaffold } from '../components/ScreenScaffold';
import { useI18n } from '../i18n/I18nProvider';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Folder'>;

export function FolderScreen({ route, navigation }: Props) {
  const { folderId, name } = route.params;
  const { t, tl } = useI18n();

  return (
    <ScreenScaffold
      bottomInset
      title={t('folder.title')}
      description={t('folder.desc', { name })}
      params={route.params}
      todo={tl('folder.todo')}
      actions={[
        {
          label: t('folder.playVideo'),
          tone: 'accent',
          onPress: () =>
            navigation.navigate('Player', {
              assetId: `${folderId}-video-1`,
              title: t('player.sampleFile'),
            }),
        },
        {
          label: t('folder.viewPhoto'),
          onPress: () =>
            navigation.navigate('Photo', {
              assetId: `${folderId}-photo-1`,
              folderId,
            }),
        },
        {
          label: t('folder.moveSelection'),
          onPress: () =>
            navigation.navigate('MoveTo', {
              assetIds: [`${folderId}-photo-1`, `${folderId}-video-1`],
            }),
        },
      ]}
    />
  );
}
