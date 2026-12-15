package com.junha.mediaplayer

import android.content.ContentValues
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.FileInputStream
import java.io.IOException

/**
 * Writes a file back out to the phone's own storage.
 *
 * What this replaces decided both the destination and the file's type from
 * its name extension. That is guesswork twice over: imported files are named
 * by us, and the gallery never told us the format to begin with. Anything
 * whose type was missing from our extension table -- an MPEG transport
 * stream, for one -- landed with no extension at all and so could not be
 * exported, ever.
 *
 * This asks the file what it is and writes that type into MediaStore
 * explicitly, so nothing depends on the name.
 *
 * A type the gallery will not take still goes out, into Downloads. Getting
 * the file off the app's private storage is the point of exporting -- that
 * storage goes when the app is uninstalled -- and a file in Downloads is out,
 * even where the gallery would not have listed it.
 */
class MediaExportModule(context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  override fun getName(): String = NAME

  /**
   * Extensions Android's own table does not carry.
   *
   * MimeTypeMap is the right first question but answers null for several
   * types a phone can hold, and MediaStore wants a display name whose
   * extension agrees with the type it is handed.
   */
  private val extraExtensions =
      mapOf(
          // The registered spelling, and the one MediaMetadataRetriever
          // actually reports. Android's own table knew the second on the
          // phone this was tested against, but not every table will.
          "video/mp2t" to "ts",
          "video/mp2ts" to "ts",
          "video/x-matroska" to "mkv",
          "video/x-ms-wmv" to "wmv",
          "video/x-flv" to "flv",
          "video/x-m4v" to "m4v",
          "video/3gpp2" to "3g2",
          "image/heic" to "heic",
          "image/heif" to "heif",
          "image/avif" to "avif",
      )

  /** What this file actually is, read from the file and not from its name. */
  private fun detectMime(file: File, isVideo: Boolean): String {
    if (isVideo) {
      val retriever = MediaMetadataRetriever()
      try {
        retriever.setDataSource(file.absolutePath)
        val mime = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_MIMETYPE)
        if (!mime.isNullOrBlank()) return mime
      } catch (_: Exception) {
        // Falls through to the name, then to a default.
      } finally {
        try {
          retriever.release()
        } catch (_: Exception) {
          // Nothing left to do about it.
        }
      }
    } else {
      val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeFile(file.absolutePath, options)
      val mime = options.outMimeType
      if (!mime.isNullOrBlank()) return mime
    }

    val fromName =
        MimeTypeMap.getSingleton().getMimeTypeFromExtension(file.extension.lowercase())
    if (!fromName.isNullOrBlank()) return fromName

    return if (isVideo) "video/mp4" else "image/jpeg"
  }

  private fun extensionFor(mime: String, file: File): String =
      MimeTypeMap.getSingleton().getExtensionFromMimeType(mime)
          ?: extraExtensions[mime]
          ?: file.extension.ifEmpty { if (mime.startsWith("video/")) "mp4" else "jpg" }

  /**
   * Resolves to where the file landed: "movies", "pictures" or "downloads".
   *
   * Rejects below Android 10, where this wants the storage permission and a
   * different API. The caller falls back to what it used before there.
   */
  @ReactMethod
  fun exportToGallery(sourcePath: String, isVideo: Boolean, promise: Promise) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      promise.reject(ERR_LEGACY, "Needs Android 10 or above")
      return
    }

    val source = File(sourcePath)
    if (!source.exists()) {
      promise.reject(ERR_MISSING, "No file at $sourcePath")
      return
    }

    val mime = detectMime(source, isVideo)
    val name = "${source.nameWithoutExtension}.${extensionFor(mime, source)}"

    // The gallery first; Downloads if it will not have this type.
    val attempts =
        if (isVideo) {
          listOf(
              Destination(
                  MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
                  Environment.DIRECTORY_MOVIES,
                  "movies",
              ),
              DOWNLOADS,
          )
        } else {
          listOf(
              Destination(
                  MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                  Environment.DIRECTORY_PICTURES,
                  "pictures",
              ),
              DOWNLOADS,
          )
        }

    var lastError: Exception? = null
    for (destination in attempts) {
      try {
        write(source, destination, name, mime)
        promise.resolve(destination.label)
        return
      } catch (e: Exception) {
        lastError = e
      }
    }

    promise.reject(ERR_FAILED, lastError?.message ?: "Export failed", lastError)
  }

  private fun write(
      source: File,
      destination: Destination,
      name: String,
      mime: String,
  ) {
    val resolver = reactApplicationContext.contentResolver
    val values =
        ContentValues().apply {
          put(MediaStore.MediaColumns.DISPLAY_NAME, name)
          put(MediaStore.MediaColumns.MIME_TYPE, mime)
          put(MediaStore.MediaColumns.RELATIVE_PATH, destination.directory)
          // Hidden from other apps until all the bytes are there, so nothing
          // reads a half-written file and caches a broken thumbnail of it.
          put(MediaStore.MediaColumns.IS_PENDING, 1)
        }

    val uri =
        resolver.insert(destination.collection, values)
            ?: throw IOException("MediaStore would not take $mime")

    try {
      val stream =
          resolver.openOutputStream(uri) ?: throw IOException("No output stream for $uri")
      stream.use { out -> FileInputStream(source).use { input -> input.copyTo(out) } }

      values.clear()
      values.put(MediaStore.MediaColumns.IS_PENDING, 0)
      resolver.update(uri, values, null, null)
    } catch (e: Exception) {
      // Leave nothing pending behind: a row with no bytes is a broken entry
      // the user would have to find and clear out themselves.
      try {
        resolver.delete(uri, null, null)
      } catch (_: Exception) {
        // The original failure is the one worth reporting.
      }
      throw e
    }
  }

  private data class Destination(
      val collection: Uri,
      val directory: String,
      val label: String,
  )

  companion object {
    const val NAME = "MediaExport"

    private val DOWNLOADS
      get() =
          Destination(
              MediaStore.Downloads.EXTERNAL_CONTENT_URI,
              Environment.DIRECTORY_DOWNLOADS,
              "downloads",
          )

    private const val ERR_LEGACY = "legacy"
    private const val ERR_MISSING = "missing"
    private const val ERR_FAILED = "failed"
  }
}
