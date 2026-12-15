package com.junha.mediaplayer

import android.content.pm.ActivityInfo
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * Lets the player turn the screen when it goes full screen.
 *
 * react-native-video can go full screen on its own, but its
 * FullScreenPlayerView never touches the orientation, so a landscape video
 * stays letterboxed in a portrait window. Nothing in React Native sets the
 * orientation either: it belongs to the Activity, which only native code can
 * reach.
 *
 * A legacy module rather than a codegen one. Bridgeless reaches these through
 * TurboModuleInteropUtils, which reads the ReactMethod annotations below, so
 * three one-line methods need no spec and no generated code.
 *
 * SENSOR_LANDSCAPE rather than LANDSCAPE so the phone may still be held
 * either way round once it is there. UNSPECIFIED on the way out hands the
 * choice back to the Activity's manifest entry and the user's rotation lock,
 * which is what it was before the player asked for anything.
 */
class ScreenOrientationModule(context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  override fun getName(): String = NAME

  @ReactMethod
  fun lockLandscape() {
    request(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE)
  }

  @ReactMethod
  fun lockPortrait() {
    request(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT)
  }

  @ReactMethod
  fun unlock() {
    request(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED)
  }

  // requestedOrientation is a UI-thread property, and a React method arrives
  // on the native modules thread.
  private fun request(orientation: Int) {
    val activity = reactApplicationContext.currentActivity ?: return
    activity.runOnUiThread { activity.requestedOrientation = orientation }
  }

  companion object {
    const val NAME = "ScreenOrientation"
  }
}
