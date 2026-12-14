import React from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScreenScaffold } from '../components/ScreenScaffold';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Unlock'>;

export function UnlockScreen({ route, navigation }: Props) {
  const { folderId, name } = route.params;

  return (
    <ScreenScaffold
      bottomInset
      title="9 Unlock private folder"
      description="Fingerprint or face unlock, with the app passcode as a fallback. On success we replace this screen with the folder, so Back doesn't land here again."
      params={route.params}
      todo={[
        'Wire up biometrics (fingerprint / face)',
        'Fallback path: app passcode',
        'Keys live in the Android Keystore',
        'Limit failed attempts',
        'Private folder contents stay out of library search',
      ]}
      actions={[
        {
          label: 'Unlock → open folder',
          tone: 'accent',
          onPress: () => navigation.replace('Folder', { folderId, name }),
        },
        {
          label: 'Cancel',
          onPress: () => navigation.goBack(),
        },
      ]}
    />
  );
}
