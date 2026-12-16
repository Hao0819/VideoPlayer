package com.junha.mediaplayer

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * Lets the progress bar choose how the player seeks while a finger is on it.
 *
 * Dragging wants the picture to follow at once and does not mind where
 * exactly it lands; letting go wants the exact frame. Exact seeking decodes
 * every frame from the keyframe before the target, which on a file with a
 * keyframe every 8 s is up to 2.5 s of waiting, so during the drag each seek
 * is answered with the nearest keyframe instead.
 *
 * The player is only known to native code ([FastSeek] is handed it), so the
 * switch has to be made here. The promise settles after the change is made,
 * so that the seek JavaScript sends next is not overtaken by it.
 */
class SeekModeModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {

  override fun getName(): String = NAME

  @ReactMethod
  fun setScrubbing(scrubbing: Boolean, promise: Promise) {
    // A player may only be touched on the thread it was made on.
    FastSeek.runOnPlayerThread {
      FastSeek.setScrubbing(scrubbing)
      promise.resolve(null)
    }
  }

  companion object {
    const val NAME = "SeekMode"
  }
}
