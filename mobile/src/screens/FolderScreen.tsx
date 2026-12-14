import React from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScreenScaffold } from '../components/ScreenScaffold';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Folder'>;

export function FolderScreen({ route, navigation }: Props) {
  const { folderId, name } = route.params;

  return (
    <ScreenScaffold
      bottomInset
      title="3 Folder contents"
      description={`Thumbnail grid for “${name}”. Selecting items reveals “Move to / Export to gallery / Delete” at the bottom.`}
      params={route.params}
      todo={[
        'Thumbnail grid, duration badge on videos',
        'Long-press to multi-select, bottom action bar',
        '“⋯” menu: set as folder cover, rename, delete folder',
        'Moving between folders only changes folderId — files never move',
      ]}
      actions={[
        {
          label: 'Play a video',
          tone: 'accent',
          onPress: () =>
            navigation.navigate('Player', {
              assetId: `${folderId}-video-1`,
              title: 'sample.mkv',
            }),
        },
        {
          label: 'View a photo',
          onPress: () =>
            navigation.navigate('Photo', {
              assetId: `${folderId}-photo-1`,
              folderId,
            }),
        },
        {
          label: 'Move selection to… (sheet)',
          onPress: () =>
            navigation.navigate('MoveTo', {
              assetIds: [`${folderId}-photo-1`, `${folderId}-video-1`],
            }),
        },
      ]}
    />
  );
}
