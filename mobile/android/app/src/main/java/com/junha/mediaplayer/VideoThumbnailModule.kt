package com.junha.mediaplayer

import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.os.Build
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.FileOutputStream

/**
 * Pulls one frame out of a video and writes it as a JPEG.
 *
 * An Image cannot read a frame out of an mp4, so a video in a grid had no
 * thumbnail at all -- an empty tile. Only the platform can decode the file,
 * through MediaMetadataRetriever, so this has to be native.
 *
 * The frame is taken a second in rather than at zero. Many videos open on
 * black or on a fade, and a thumbnail of black says nothing about the video.
 * A file shorter than that falls back to the first frame it can find.
 */
class VideoThumbnailModule(context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  override fun getName(): String = NAME

  /**
   * How long the video is, in milliseconds, or null if it would not say.
   *
   * Only ever called on a retriever whose setDataSource already returned.
   * Asking one that never opened throws IllegalStateException -- that is
   * the bug in the gallery library's own duration support, which calls
   * extractMetadata after a failed setDataSource and takes the process down
   * with it. Our thumbnails exist because of it; this must not repeat it.
   */
  private fun readDuration(retriever: MediaMetadataRetriever): Long? =
      try {
        retriever
            .extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
            ?.toLongOrNull()
            ?.takeIf { it > 0 }
      } catch (e: Exception) {
        null
      }

  /**
   * The length of a video that already has a thumbnail, so an import from
   * before this existed can be filled in without decoding a frame again.
   */
  @ReactMethod
  fun duration(sourcePath: String, promise: Promise) {
    val retriever = MediaMetadataRetriever()
    try {
      // If this throws, nothing else touches the retriever.
      retriever.setDataSource(sourcePath)
      val ms = readDuration(retriever)
      if (ms == null) {
        promise.reject(ERR_FAILED, "No duration in $sourcePath")
      } else {
        promise.resolve(ms.toDouble())
      }
    } catch (e: Exception) {
      promise.reject(ERR_FAILED, e.message, e)
    } finally {
      try {
        retriever.release()
      } catch (e: Exception) {
        // As in create: some vendor builds throw here.
      }
    }
  }

  @ReactMethod
  fun create(sourcePath: String, destPath: String, maxSize: Int, promise: Promise) {
    val retriever = MediaMetadataRetriever()
    try {
      retriever.setDataSource(sourcePath)

      val frame =
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            // Scales while decoding, so a 4K frame is never held whole.
            retriever.getScaledFrameAtTime(
                FRAME_AT_US,
                MediaMetadataRetriever.OPTION_CLOSEST_SYNC,
                maxSize,
                maxSize,
            )
                ?: retriever.getScaledFrameAtTime(
                    0,
                    MediaMetadataRetriever.OPTION_CLOSEST_SYNC,
                    maxSize,
                    maxSize,
                )
          } else {
            val full =
                retriever.getFrameAtTime(
                    FRAME_AT_US,
                    MediaMetadataRetriever.OPTION_CLOSEST_SYNC,
                )
                    ?: retriever.getFrameAtTime(0)
            full?.let { scaleDown(it, maxSize) }
          }

      if (frame == null) {
        // No decoder for this file, or no frame it could reach. The caller
        // keeps showing an empty tile, which is what it showed before.
        promise.reject(ERR_NO_FRAME, "No frame could be read from $sourcePath")
        return
      }

      File(destPath).parentFile?.mkdirs()
      FileOutputStream(destPath).use { out ->
        frame.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, out)
      }
      frame.recycle()

      // The duration comes off the retriever that is already open, so a
      // video that gets a thumbnail gets its length in the same pass.
      val facts = Arguments.createMap()
      facts.putString("path", destPath)
      readDuration(retriever)?.let { facts.putDouble("durationMs", it.toDouble()) }
      promise.resolve(facts)
    } catch (e: Exception) {
      promise.reject(ERR_FAILED, e.message, e)
    } finally {
      // release() throws on some vendor builds when the source never opened.
      try {
        retriever.release()
      } catch (_: Exception) {
        // Nothing left to do about it; the frame is already written or lost.
      }
    }
  }

  private fun scaleDown(source: Bitmap, maxSize: Int): Bitmap {
    val longest = maxOf(source.width, source.height)
    if (longest <= maxSize) return source
    val scale = maxSize.toFloat() / longest
    val scaled =
        Bitmap.createScaledBitmap(
            source,
            (source.width * scale).toInt().coerceAtLeast(1),
            (source.height * scale).toInt().coerceAtLeast(1),
            true,
        )
    if (scaled !== source) source.recycle()
    return scaled
  }

  companion object {
    const val NAME = "VideoThumbnail"
    private const val FRAME_AT_US = 1_000_000L
    private const val JPEG_QUALITY = 80
    private const val ERR_NO_FRAME = "no_frame"
    private const val ERR_FAILED = "failed"
  }
}
