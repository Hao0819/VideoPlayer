import React from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ScreenScaffold } from '../components/ScreenScaffold';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function PickerScreen() {
  const navigation = useNavigation<Nav>();

  return (
    <ScreenScaffold
      title="5 Pick from gallery"
      description="Choose photos and videos, set the destination folder, toggle “Delete originals after import”."
      todo={[
        'Request READ_MEDIA_IMAGES / READ_MEDIA_VIDEO (API 33+)',
        'Handle partial access, READ_MEDIA_VISUAL_USER_SELECTED (API 34+, this device will hit it)',
        'Gallery thumbnail grid with multi-select',
        'Destination folder picker, can create one inline',
        'Toggle: delete originals after import',
      ]}
      actions={[
        {
          label: 'Start import (3 items)',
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
