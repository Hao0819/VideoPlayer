import React from 'react';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../i18n/I18nProvider';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { TabIcon } from '../components/TabIcon';
import { LibraryScreen } from '../screens/LibraryScreen';
import { PickerScreen } from '../screens/PickerScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { colors, fontSize } from '../theme';
import type { TabParamList } from './types';

const Tab = createBottomTabNavigator<TabParamList>();

type IconProps = { color: string };

const renderLibraryIcon = ({ color }: IconProps) => (
  <TabIcon name="library" color={color} />
);
const renderImportIcon = ({ color }: IconProps) => (
  <TabIcon name="import" color={color} />
);
const renderSettingsIcon = ({ color }: IconProps) => (
  <TabIcon name="settings" color={color} />
);

/**
 * The bottom tab bar: Library / Import / Settings.
 * Do not set a height -- let bottom-tabs derive it from the safe area.
 * Android 15 forces edge-to-edge, and a fixed height ends up sitting under
 * the gesture bar.
 */
export function TabNavigator() {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.border,
          borderTopWidth: StyleSheet.hairlineWidth,
        },
        tabBarLabelStyle: {
          fontSize: fontSize.caption,
          fontWeight: '600',
        },
        // Android 15 forces edge-to-edge, so content runs under the status
        // bar by default. Absorbing the top inset here means no screen inside
        // the tab bar has to handle it itself.
        sceneStyle: {
          backgroundColor: colors.background,
          paddingTop: insets.top,
        },
      }}>
      <Tab.Screen
        name="Library"
        component={LibraryScreen}
        options={{
          title: t('tab.library'),
          tabBarIcon: renderLibraryIcon,
        }}
      />
      <Tab.Screen
        name="Picker"
        component={PickerScreen}
        options={{
          title: t('tab.import'),
          tabBarIcon: renderImportIcon,
        }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{
          title: t('tab.settings'),
          tabBarIcon: renderSettingsIcon,
        }}
      />
    </Tab.Navigator>
  );
}
