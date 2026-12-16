package com.junha.mediaplayer

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

/** This app's own native modules. Autolinking only covers packages. */
class AppPackage : ReactPackage {

  override fun createNativeModules(
      reactContext: ReactApplicationContext
  ): List<NativeModule> =
      listOf(
          ScreenOrientationModule(reactContext),
          VideoThumbnailModule(reactContext),
          BiometricModule(reactContext),
          MediaExportModule(reactContext),
          ZipModule(reactContext),
          RemuxModule(reactContext),
          SeekModeModule(reactContext),
      )

  override fun createViewManagers(
      reactContext: ReactApplicationContext
  ): List<ViewManager<*, *>> = emptyList()
}
