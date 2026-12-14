import React from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScreenScaffold } from '../components/ScreenScaffold';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Importing'>;

export function ImportingScreen({ route, navigation }: Props) {
  return (
    <ScreenScaffold
      bottomInset
      title="6 Importing"
      description="Copy → verify → delete originals, with per-item progress. The core flow of the whole project."
      params={route.params}
      todo={[
        'Copy into context.filesDir, progress per item',
        'Compare size or hash to confirm the copy is complete',
        'Only request deletion after verification: MediaStore.createDeleteRequest()',
        'Foreground service dataSync + FOREGROUND_SERVICE_DATA_SYNC so Android will not kill it',
        'Android 15 caps dataSync at 6 cumulative hours — chunk large batches',
        'Never delete originals if the copy was interrupted or failed verification',
        'Handle the user declining the system delete dialog',
        'Pre-check free storage space',
      ]}
      actions={[
        {
          label: 'Done → back to Library',
          tone: 'accent',
          onPress: () => navigation.popTo('Tabs', { screen: 'Library' }),
        },
      ]}
    />
  );
}
