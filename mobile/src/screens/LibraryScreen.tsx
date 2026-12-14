import React from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ScreenScaffold } from '../components/ScreenScaffold';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function LibraryScreen() {
  const navigation = useNavigation<Nav>();

  return (
    <ScreenScaffold
      title="1 Library"
      description="Folder grid, filters (All / Videos / Photos), recently added. The home screen."
      todo={[
        'Folder grid; cover is the photo the user picked, else the first item',
        'Top filter: All / Videos / Photos',
        'Recently added, horizontal list',
        'Private folders show here but stay out of search results',
      ]}
      actions={[
        {
          label: 'New folder (sheet)',
          tone: 'accent',
          onPress: () => navigation.navigate('NewFolder'),
        },
        {
          label: 'Open “Uncategorized”',
          onPress: () =>
            navigation.navigate('Folder', {
              folderId: 'uncategorized',
              name: 'Uncategorized',
            }),
        },
        {
          label: 'Open private folder (needs unlock)',
          onPress: () =>
            navigation.navigate('Unlock', {
              folderId: 'private-demo',
              name: 'Private',
            }),
        },
      ]}
    />
  );
}
