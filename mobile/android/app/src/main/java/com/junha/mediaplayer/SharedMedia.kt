package com.junha.mediaplayer

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import com.facebook.react.ReactApplication
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext

/**
 * Media shared into the app from the gallery or another app.
 *
 * No TurboModule and no codegen: React Native already offers the two hooks
 * this needs. A cold start passes the uris in as the root component's initial
 * props through getLaunchOptions, and a share that arrives while the app is
 * running is emitted as a device event. Writing a module would only add a
 * spec and a build step to reach the same two places.
 *
 * The three libraries that do this are all unusable here: two stopped before
 * the new architecture and have no codegen at all, and the third needs Expo
 * modules, which this project cannot install on React Native 0.89.
 */
object SharedMedia {
  const val EVENT = "sharedMediaReceived"

  /**
   * Zips are let in so their contents can be imported.
   *
   * Only the two types a file manager actually declares for a .zip.
   * application/octet-stream is what some of them send instead, and it is
   * deliberately not here: accepting it would put this app in the share
   * sheet for every file Android cannot identify.
   */
  private val ARCHIVE_TYPES = setOf("application/zip", "application/x-zip-compressed")
  const val URIS_KEY = "sharedMediaUris"
  const val TYPES_KEY = "sharedMediaTypes"

  /**
   * The uris in a share intent, with each one's mime type, or null when the
   * intent is not a media share.
   *
   * The mime type is read per uri from the ContentResolver rather than taken
   * from intent.type, which is only a wildcard such as image-slash-star for
   * a multi-item share and so
   * cannot say what any individual file is. The import flow has no other way
   * to tell a photo from a video, or to name the copy it writes.
   */
  private fun extract(activity: Activity, intent: Intent?): Pair<List<String>, List<String>>? {
    if (intent == null) return null

    val uris: List<Uri> = when (intent.action) {
      Intent.ACTION_SEND -> listOfNotNull(parcelable(intent))
      Intent.ACTION_SEND_MULTIPLE -> parcelableList(intent)
      else -> return null
    }
    if (uris.isEmpty()) return null

    val resolver = activity.contentResolver
    val accepted = mutableListOf<String>()
    val types = mutableListOf<String>()
    for (uri in uris) {
      val type = resolver.getType(uri) ?: continue
      val wanted =
          type.startsWith("image/") || type.startsWith("video/") || type in ARCHIVE_TYPES
      if (!wanted) continue
      accepted.add(uri.toString())
      types.add(type)
    }

    return if (accepted.isEmpty()) null else Pair(accepted, types)
  }

  @Suppress("DEPRECATION")
  private fun parcelable(intent: Intent): Uri? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
    } else {
      intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
    }

  @Suppress("DEPRECATION")
  private fun parcelableList(intent: Intent): List<Uri> =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
    } else {
      intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM).orEmpty()
    }

  /** Initial props for a cold start, or null when nothing was shared. */
  fun launchOptions(activity: Activity, intent: Intent?): Bundle? {
    val (uris, types) = extract(activity, intent) ?: return null
    return Bundle().apply {
      putStringArrayList(URIS_KEY, ArrayList(uris))
      putStringArrayList(TYPES_KEY, ArrayList(types))
    }
  }

  /**
   * Tell JS about a share that arrived while the app was already running.
   *
   * MainActivity is launchMode="singleTask", so Android does not start a
   * second activity for it: the intent goes to onNewIntent and nothing else
   * would ever see it.
   */
  fun emit(activity: Activity, intent: Intent?) {
    val (uris, types) = extract(activity, intent) ?: return
    val context: ReactContext =
      (activity.application as? ReactApplication)?.reactHost?.currentReactContext ?: return

    val uriArray = Arguments.createArray()
    uris.forEach { uriArray.pushString(it) }
    val typeArray = Arguments.createArray()
    types.forEach { typeArray.pushString(it) }

    val payload = Arguments.createMap().apply {
      putArray(URIS_KEY, uriArray)
      putArray(TYPES_KEY, typeArray)
    }

    // ReactContext.emitDeviceEvent is the supported way in; it resolves
    // RCTDeviceEventEmitter and skips the call when JS is not listening yet,
    // which reaching for getJSModule directly would not.
    context.emitDeviceEvent(EVENT, payload)
  }
}
