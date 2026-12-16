package com.junha.mediaplayer

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.WindowManager
import androidx.media3.transformer.Composition
import androidx.media3.common.MediaItem
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.RandomAccessFile

/**
 * Writes an MPEG-TS file out again as an mp4, to a NEW file.
 *
 * Why: a transport stream has no index and often no length, so seeking in
 * one lands on whatever keyframe comes after a guessed byte position, and a
 * damaged tail leaves it with no length at all. An mp4 has both.
 *
 * It uses Media3's Transformer, which reads the stream with the same parser
 * the player uses and copies the compressed audio and video across without
 * decoding them. An earlier attempt used MediaExtractor and stopped reading
 * after about ten seconds; this module therefore never decides by itself
 * that a result is good. It only writes the file. The caller checks it, and
 * this module never touches the input and never deletes anything but a
 * file it was asked to write.
 */
class RemuxModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = NAME

  private val main = Handler(Looper.getMainLooper())

  /**
   * What happened, in files/remux.txt, because the phone filters out what an
   * app writes to logcat. Read it with:
   *   adb exec-out run-as com.junha.mediaplayer cat files/remux.txt
   */
  private fun note(line: String) {
    try {
      val stamp = java.text.SimpleDateFormat("HH:mm:ss.SSS", java.util.Locale.US)
          .format(java.util.Date())
      File(reactContext.filesDir, "remux.txt").appendText("$stamp  $line\n")
    } catch (e: Exception) {
      // Never let the note cost the conversion it describes.
    }
  }

  /** Only touched on the main thread. */
  private var running: Transformer? = null

  /**
   * Whether the file starts like a transport stream: 47 sync bytes exactly
   * one packet (188 bytes) apart, within the first kilobyte. A little junk in
   * front is allowed, because one file in the library has a picture glued on
   * before the stream and plays fine.
   */
  @ReactMethod
  fun isTransportStream(path: String, promise: Promise) {
    try {
      val head = ByteArray(PROBE_BYTES)
      val read =
          RandomAccessFile(path, "r").use { file -> file.read(head) }
      if (read <= 0) {
        promise.resolve(false)
        return
      }
      var found = false
      var start = 0
      while (start < read && !found) {
        found = isSyncRun(head, read, start)
        start += 1
      }
      promise.resolve(found)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  private fun isSyncRun(bytes: ByteArray, size: Int, start: Int): Boolean {
    for (packet in 0 until SYNC_RUN) {
      val at = start + packet * PACKET
      if (at >= size || bytes[at] != SYNC) return false
    }
    return true
  }

  /**
   * Rewrites [inputPath] as an mp4 at [outputPath]. Resolves with the size
   * written, once the file is closed; rejects on any error. It does not judge
   * whether the result is complete -- see the class comment.
   */
  @ReactMethod
  fun convert(inputPath: String, outputPath: String, promise: Promise) {
    main.post {
      if (running != null) {
        promise.reject(ERR_BUSY, "A conversion is already running")
        return@post
      }

      keepScreenOn(true)
      note("convert start: $inputPath -> $outputPath (input ${File(inputPath).length()} bytes)")

      val finish = { block: () -> Unit ->
        running = null
        keepScreenOn(false)
        block()
      }

      try {
        val transformer =
            Transformer.Builder(reactContext)
                .addListener(
                    object : Transformer.Listener {
                      override fun onCompleted(
                          composition: Composition,
                          exportResult: ExportResult,
                      ) {
                        // Off the main thread: the file can be gigabytes and the
                        // repair reads and rewrites its tail.
                        Thread {
                              note(
                                  "transformer done: ${File(outputPath).length()} bytes, " +
                                      "duration ${exportResult.durationMs} ms")
                              val outcome =
                                  try {
                                    Mp4Config.repair(outputPath, inputPath)
                                  } catch (e: Exception) {
                                    note("repair threw: $e")
                                    Mp4Config.Result.UNFIXABLE
                                  }
                              note("repair: $outcome, file now ${File(outputPath).length()} bytes")
                              main.post {
                                finish {
                                  if (outcome == Mp4Config.Result.UNFIXABLE) {
                                    promise.reject(
                                        ERR_NO_CONFIG,
                                        "The mp4 has no decoder configuration and none could be added",
                                    )
                                  } else {
                                    val result = Arguments.createMap()
                                    result.putDouble("bytes", File(outputPath).length().toDouble())
                                    result.putBoolean(
                                        "repaired", outcome == Mp4Config.Result.REPAIRED)
                                    promise.resolve(result)
                                  }
                                }
                              }
                            }
                            .start()
                      }

                      override fun onError(
                          composition: Composition,
                          exportResult: ExportResult,
                          exportException: ExportException,
                      ) {
                        note(
                            "transformer error: code=${exportException.errorCodeName} " +
                                "message=${exportException.message} " +
                                "cause=${exportException.cause}")
                        finish {
                          promise.reject(ERR_FAILED, exportException.message, exportException)
                        }
                      }
                    }
                )
                .build()

        running = transformer
        val item =
            EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(File(inputPath)))).build()
        transformer.start(item, outputPath)
      } catch (e: Exception) {
        note("convert threw: $e")
        finish { promise.reject(ERR_FAILED, e.message, e) }
      }
    }
  }

  /** Stops the running conversion. The unfinished file is the caller's to remove. */
  @ReactMethod
  fun cancel() {
    main.post { running?.cancel() }
  }

  /** The screen sleeping would suspend the app part-way through a big file. */
  private fun keepScreenOn(on: Boolean) {
    val activity = reactContext.currentActivity ?: return
    activity.runOnUiThread {
      if (on) {
        activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      } else {
        activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      }
    }
  }

  companion object {
    const val NAME = "Remux"
    private const val ERR_BUSY = "busy"
    private const val ERR_FAILED = "failed"
    const val ERR_NO_CONFIG = "no_config"
    private const val PACKET = 188
    private const val SYNC_RUN = 4
    private const val SYNC: Byte = 0x47
    private const val PROBE_BYTES = 1024 + PACKET * SYNC_RUN
  }
}
