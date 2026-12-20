package com.junha.mediaplayer

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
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
  /**
   * Stands in for a mime type when a share arrived carrying no file at all.
   *
   * It goes in the refused list so that the import screen opens and says so.
   * Before this, such a share did nothing whatsoever -- the app was in the
   * share sheet, was tapped, and then behaved exactly as if it had not been.
   *
   * Must match sharedMedia.ts.
   */
  const val NO_FILE = "no-file"
  const val URIS_KEY = "sharedMediaUris"
  const val TYPES_KEY = "sharedMediaTypes"
  const val REJECTED_KEY = "sharedMediaRejected"

  /** What one share held: what will be imported, and what was turned away. */
  private class Intake(
      val uris: List<String>,
      val types: List<String>,
      /** The type each refused item reported, or "unknown" when it reported none. */
      val rejected: List<String>,
  )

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
  private fun extract(activity: Activity, intent: Intent?): Intake? {
    if (intent == null) return null

    val handled =
        intent.action == Intent.ACTION_SEND ||
            intent.action == Intent.ACTION_SEND_MULTIPLE ||
            intent.action == Intent.ACTION_VIEW
    if (!handled) return null

    val uris = sharedUris(intent)
    if (uris.isEmpty()) {
      // The share was meant for this app and reached it, so saying nothing
      // is the one answer that cannot be right.
      return Intake(emptyList(), emptyList(), listOf(NO_FILE))
    }

    val accepted = mutableListOf<String>()
    val types = mutableListOf<String>()
    val rejected = mutableListOf<String>()
    for (uri in uris) {
      val type = resolveType(activity, intent, uri)
      val wanted =
          type != null &&
              (type.startsWith("image/") || type.startsWith("video/") || type in ARCHIVE_TYPES)
      if (!wanted) {
        // Kept rather than dropped without a word. A share that is turned
        // away entirely used to do nothing at all, which looks identical to
        // the share never having arrived and gives no way to tell the two
        // apart. The type that was refused is what is needed to fix it.
        rejected.add(type ?: "unknown")
        continue
      }
      accepted.add(uri.toString())
      types.add(type!!)
    }

    return Intake(accepted, types, rejected)
  }

  /**
   * Every uri a share or an open-with intent might be carrying.
   *
   * EXTRA_STREAM is where a share is supposed to put it, and for a long time
   * that was the only place this looked. Plenty of senders do not put it
   * there: many file managers and transfer apps attach the file as ClipData
   * instead, which is what gives the receiving app its read permission, and
   * never set the extra at all. ACTION_VIEW -- "open with" -- puts it in the
   * intent's data instead of either. All three are read, because a share
   * that carried a file this could not find looked from the outside like a
   * share that did nothing.
   *
   * A set keeps the order and drops repeats: Android's own share sheet fills
   * in ClipData from EXTRA_STREAM, so the same uri usually arrives twice.
   */
  private fun sharedUris(intent: Intent): List<Uri> {
    val found = LinkedHashSet<Uri>()

    when (intent.action) {
      Intent.ACTION_SEND -> parcelable(intent)?.let { found.add(it) }
      Intent.ACTION_SEND_MULTIPLE -> found.addAll(parcelableList(intent))
    }

    intent.clipData?.let { clip ->
      for (i in 0 until clip.itemCount) {
        clip.getItemAt(i).uri?.let { found.add(it) }
      }
    }

    intent.data?.let { found.add(it) }

    return found.toList()
  }

  /**
   * What kind of file a shared uri is, as well as it can be told.
   *
   * The provider's own answer comes first and is used when it is specific.
   * Some providers say nothing, or say application/octet-stream, which is a
   * way of saying they do not know: a gallery's private or hidden albums are
   * served by a provider of its own, and what it reports for them cannot be
   * assumed to match what it reports for ordinary photos. Rather than turn
   * those away, the intent's type is tried, then the file's extension, and
   * last of all a wildcard such as image-slash-star, which still says whether
   * it is a picture or a video even though it cannot say which format.
   */
  private fun resolveType(activity: Activity, intent: Intent, uri: Uri): String? {
    val resolver = activity.contentResolver

    val declared = try { resolver.getType(uri) } catch (e: Exception) { null }
    if (isSpecific(declared)) return declared

    val shared = intent.type
    if (isSpecific(shared)) return shared

    val name = displayName(activity, uri)
    val extension = name?.substringAfterLast('.', "")?.lowercase().orEmpty()
    if (extension.isNotEmpty()) {
      val guessed = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension)
      if (isSpecific(guessed)) return guessed
    }

    // A wildcard from the intent is better than nothing: it is the sender's
    // own statement that this is a picture or a video.
    if (shared != null && (shared.startsWith("image/") || shared.startsWith("video/"))) {
      return shared
    }
    return declared ?: shared
  }

  /** A type that actually names a format, not a shrug. */
  private fun isSpecific(type: String?): Boolean =
      type != null && type != "application/octet-stream" && !type.endsWith("/*")

  private fun displayName(activity: Activity, uri: Uri): String? =
      try {
        activity.contentResolver
            .query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            ?.use { cursor ->
              if (cursor.moveToFirst()) cursor.getString(0) else null
            } ?: uri.lastPathSegment
      } catch (e: Exception) {
        uri.lastPathSegment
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
    val intake = extract(activity, intent) ?: return null
    return Bundle().apply {
      putStringArrayList(URIS_KEY, ArrayList(intake.uris))
      putStringArrayList(TYPES_KEY, ArrayList(intake.types))
      putStringArrayList(REJECTED_KEY, ArrayList(intake.rejected))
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
    val intake = extract(activity, intent) ?: return
    val context: ReactContext =
      (activity.application as? ReactApplication)?.reactHost?.currentReactContext ?: return

    val uriArray = Arguments.createArray()
    intake.uris.forEach { uriArray.pushString(it) }
    val typeArray = Arguments.createArray()
    intake.types.forEach { typeArray.pushString(it) }
    val rejectedArray = Arguments.createArray()
    intake.rejected.forEach { rejectedArray.pushString(it) }

    val payload = Arguments.createMap().apply {
      putArray(URIS_KEY, uriArray)
      putArray(TYPES_KEY, typeArray)
      putArray(REJECTED_KEY, rejectedArray)
    }

    // ReactContext.emitDeviceEvent is the supported way in; it resolves
    // RCTDeviceEventEmitter and skips the call when JS is not listening yet,
    // which reaching for getJSModule directly would not.
    context.emitDeviceEvent(EVENT, payload)
  }
}
