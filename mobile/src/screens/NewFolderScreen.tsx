import React from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScreenScaffold } from '../components/ScreenScaffold';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'NewFolder'>;

export function NewFolderScreen({ navigation }: Props) {
  return (
    <ScreenScaffold
      bottomInset
      title="2 New folder"
      description="Name, optional cover photo, private toggle. Bottom sheet."
      todo={[
        'Name field with duplicate check',
        'Cover photo optional; falls back to the first item, changeable later',
        'Private toggle — turning it on requires biometric unlock',
        'Write to the Folder table: id / name / coverAssetId / isPrivate / createdAt',
      ]}
      actions={[
        {
          label: 'Create',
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
