import React from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScreenScaffold } from '../components/ScreenScaffold';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'MoveTo'>;

export function MoveToScreen({ route, navigation }: Props) {
  return (
    <ScreenScaffold
      bottomInset
      title="4 Move to folder"
      description="Pick a destination folder, or create a new one. Bottom sheet."
      params={route.params}
      todo={[
        'Folder list showing the item count of each',
        '“New folder” entry at the top of the list',
        'Moving only changes Asset.folderId — files never move',
      ]}
      actions={[
        {
          label: 'Move here',
          tone: 'accent',
          onPress: () => navigation.goBack(),
        },
        {
          label: 'Cancel',
          onPress: () => navigation.goBack(),
        },
      ]}
    />
  );
}
