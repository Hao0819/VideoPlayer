/**
 * Media player, phone edition
 * Design: https://claude.ai/artifact/1tueAs9ahpMmcw2PnvydAV
 *
 * @format
 */

import React, { useCallback, useEffect, useRef } from 'react';
import { StatusBar, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  DarkTheme,
  NavigationContainer,
  StackActions,
  createNavigationContainerRef,
  type Theme,
} from '@react-navigation/native';
import { I18nProvider } from './src/i18n/I18nProvider';
import { RootNavigator } from './src/navigation/RootNavigator';
import {
  isEmptyIntake,
  sharedMediaFromProps,
  subscribeSharedMedia,
} from './src/services/sharedMedia';
import type { SharedIntake } from './src/services/sharedMedia';
import type { RootStackParamList } from './src/navigation/types';
import { reclaimSpace } from './src/services/storage';
import { colors } from './src/theme';

/** Dark theme, from the design's visual spec */
const navigationTheme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.accent,
    background: colors.background,
    card: colors.tabBar,
    text: colors.textPrimary,
    border: colors.border,
    notification: colors.danger,
  },
};

/**
 * A ref rather than a screen's own useNavigation, because media shared into
 * the app arrives above the navigator: as this component's initial props on a
 * cold start, and as a device event afterwards. Neither is inside a screen.
 */
const navigationRef = createNavigationContainerRef<RootStackParamList>();

function App(props: unknown) {
  /**
   * Shared media waiting to be handed to the importer.
   *
   * Two things can be out of step. A cold-start share is in the props before
   * the navigator exists, and a share that arrives while the app is running
   * finds the navigator already there. Both land here and are flushed once it
   * is safe, which keeps one path instead of two.
   *
   * undefined means the props have not been read yet; null means they have
   * been read and handled. Reading them once matters -- they never change for
   * the life of this component, so reading them again would import the same
   * files a second time.
   */
  const pending = useRef<SharedIntake | null | undefined>(undefined);
  if (pending.current === undefined) {
    pending.current = sharedMediaFromProps(props);
  }

  const navigatorReady = useRef(false);

  /**
   * Clear what earlier runs left behind, once, at start.
   *
   * Not while a share is waiting: that import is about to unpack into the
   * very directory the sweep empties, and the two racing would delete files
   * the import is still copying. A share that arrives later is safe, because
   * by then this has long finished.
   */
  useEffect(() => {
    const intake = pending.current;
    if (intake && !isEmptyIntake(intake)) return;
    reclaimSpace().catch(() => {
      // Housekeeping. Nothing above it should ever notice it failed.
    });
  }, []);

  const flush = useCallback(() => {
    if (!navigatorReady.current || !navigationRef.isReady()) return;
    const intake = pending.current;
    if (!intake || isEmptyIntake(intake)) return;
    pending.current = null;

    // push, not navigate. navigate would find the Importing screen already
    // there after a first share and only update its params, and that screen
    // starts its run on mount -- so the second batch would be dropped without
    // a trace. push gives each share its own screen and its own run.
    //
    // The originals are left alone. The user shared these, which says nothing
    // about wanting them gone, and a uri from another app's FileProvider
    // cannot go through MediaStore anyway. No folder was chosen either, so
    // they land in Uncategorised and can be moved later.
    navigationRef.dispatch(
      StackActions.push('Importing', {
        items: intake.media,
        archives: intake.archives,
        rejected: intake.rejected,
        targetFolderId: null,
        deleteOriginals: false,
      }),
    );
  }, []);

  useEffect(
    () =>
      subscribeSharedMedia(intake => {
        pending.current = intake;
        flush();
      }),
    [flush],
  );

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <StatusBar barStyle="light-content" />
        <I18nProvider>
          <NavigationContainer
            ref={navigationRef}
            theme={navigationTheme}
            onReady={() => {
              navigatorReady.current = true;
              flush();
            }}>
            <RootNavigator />
          </NavigationContainer>
        </I18nProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});

export default App;
