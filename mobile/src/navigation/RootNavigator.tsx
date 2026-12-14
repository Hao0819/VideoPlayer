import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { FolderScreen } from '../screens/FolderScreen';
import { ImportingScreen } from '../screens/ImportingScreen';
import { MoveToScreen } from '../screens/MoveToScreen';
import { NewFolderScreen } from '../screens/NewFolderScreen';
import { PhotoScreen } from '../screens/PhotoScreen';
import { PlayerScreen } from '../screens/PlayerScreen';
import { UnlockScreen } from '../screens/UnlockScreen';
import { colors, radius } from '../theme';
import { TabNavigator } from './TabNavigator';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * The root stack, in four groups:
 *   1. Tabs                                 the tab bar
 *   2. Pushed screens with a back header    Folder / Unlock / Importing
 *   3. Bottom sheets                        NewFolder / MoveTo
 *   4. Immersive full screen, own controls  Player / Photo
 */
export function RootNavigator() {
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}>
      <Stack.Screen name="Tabs" component={TabNavigator} />

      <Stack.Group
        screenOptions={{
          headerShown: true,
          headerTitle: '',
          headerShadowVisible: false,
          headerTintColor: colors.textPrimary,
          headerStyle: { backgroundColor: colors.background },
        }}>
        <Stack.Screen name="Folder" component={FolderScreen} />
        <Stack.Screen name="Unlock" component={UnlockScreen} />
        <Stack.Screen name="Importing" component={ImportingScreen} />
      </Stack.Group>

      <Stack.Group
        screenOptions={{
          presentation: 'formSheet',
          sheetCornerRadius: radius.sheet,
          sheetAllowedDetents: [0.6, 1],
          sheetGrabberVisible: true,
          contentStyle: { backgroundColor: colors.card },
        }}>
        <Stack.Screen name="NewFolder" component={NewFolderScreen} />
        <Stack.Screen name="MoveTo" component={MoveToScreen} />
      </Stack.Group>

      <Stack.Group screenOptions={{ animation: 'fade' }}>
        <Stack.Screen name="Player" component={PlayerScreen} />
        <Stack.Screen name="Photo" component={PhotoScreen} />
      </Stack.Group>
    </Stack.Navigator>
  );
}
