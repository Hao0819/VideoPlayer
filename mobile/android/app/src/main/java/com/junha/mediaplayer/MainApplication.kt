package com.junha.mediaplayer

import android.app.Application
import com.brentvatne.react.ReactNativeVideoManager
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // Ours, so autolinking does not see it.
          add(AppPackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()

    loadReactNative(this)

    // Before any <Video> exists, so every player it hands out is already set
    // to seek to the nearest keyframe. See FastSeek.
    FastSeek.attach(this)
    ReactNativeVideoManager.getInstance().registerPlugin(FastSeek)

    // Must come after loadReactNative: RN installs its own uncaught
    // exception handler on startup, so installing ours first just gets it
    // replaced -- which is how the first version caught nothing. Installing
    // afterwards wraps RN's handler and hands the exception straight back.
    //
    // MagicOS silences logcat on the test device, so writing the stack to
    // disk is the only way to read it. See CrashLogger.
    if (BuildConfig.DEBUG) {
      CrashLogger.install(this)
    }
  }
}
