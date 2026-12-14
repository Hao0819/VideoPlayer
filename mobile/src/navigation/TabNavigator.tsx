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
 * 底部标签栏:资源库 / 导入 / 设置。
 * 不设 height —— 交给 bottom-tabs 自己按安全区算,否则在 Android 15
 * 强制 edge-to-edge 下会被手势条压住。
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
        // Android 15 强制 edge-to-edge,内容默认铺到状态栏下面。
        // 在这里统一吃掉 top inset,标签栏内所有页面都不用各自处理。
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
