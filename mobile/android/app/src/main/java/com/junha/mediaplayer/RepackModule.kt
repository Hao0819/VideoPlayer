package com.junha.mediaplayer

import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import java.io.File
import java.io.FileInputStream
import java.io.RandomAccessFile
import java.nio.ByteBuffer

/**
 * Moves a transport stream into an mp4 container without re-encoding it.
 *
 * MPEG-TS carries no index. To reach a position a player has to guess a byte
 * offset from the bitrate and then scan the stream for a sync byte, which is
 * why seeking in these files takes seconds however the seek is configured,
 * and why MediaMetadataRetriever cannot say how long one is. mp4 stores both:
 * a sync-sample table for the keyframes and a time-to-sample table for the
 * timeline.
 *
 * The samples themselves are copied across untouched -- no decoder is
 * involved and no quality is lost. The cost is reading and writing the file
 * once.
 *
 * The source is only deleted by the caller, and only once this has returned,
 * so a failure anywhere leaves the original where it was.
 */
class RepackModule(context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  override fun getName() = NAME

  /**
   * Rewrite [sourcePath] into [destPath] as mp4, if it is a transport stream.
   *
   * Resolves { changed: false } for anything else, including a file this
   * cannot read -- the caller keeps what it had. Rejects only when the file
   * was a transport stream and rewriting it went wrong.
   */
  @ReactMethod
  fun toMp4(sourcePath: String, destPath: String, promise: Promise) {
    val source = File(sourcePath)
    val start = if (source.isFile) transportStreamStart(source) else NOT_FOUND
    if (start == NOT_FOUND) {
      promise.resolve(unchanged())
      return
    }

    val dest = File(destPath)
    try {
      promise.resolve(remux(source, start, dest))
    } catch (e: Exception) {
      // A half-written mp4 is worse than none: the caller would keep a file
      // that plays for part of its length. The transport stream is still
      // there and is still what the row points at.
      dest.delete()
      promise.reject(ERR_FAILED, e.message ?: "repack failed", e)
    }
  }

/**
   * Where the transport stream starts, or [NOT_FOUND] if there is not one.
   *
   * Usually zero. It is not always: one video in this library is a stream
   * with a 70-byte 1x1 PNG glued to the front, which is how something gets
   * into a gallery that will only accept an image, and the gallery then
   * reported it as video/mp4 because that is what it was told. A stream that
   * begins a little way in is still a stream, and skipping to it costs
   * nothing.
   *
   * Packets are a fixed 188 bytes and each opens with 0x47. One of those
   * proves nothing -- a twentieth of all files open with one -- so what is
   * being looked for is twenty in a row at that exact spacing, which no
   * ordinary file produces by chance.
   */
  private fun transportStreamStart(file: File): Long {
    val span = PACKET.toLong() * PACKETS_TO_CONFIRM
    if (file.length() < span) return NOT_FOUND

    val window = ByteArray(minOf(MAX_PREFIX + span, file.length()).toInt())
    try {
      RandomAccessFile(file, "r").use { raf -> raf.readFully(window) }
    } catch (e: Exception) {
      return NOT_FOUND
    }

    for (start in 0..(window.size - span.toInt())) {
      val aligned =
          (0 until PACKETS_TO_CONFIRM).all { packet ->
            window[start + packet * PACKET].toInt() and 0xFF == SYNC
          }
      if (aligned) return start.toLong()
    }
    return NOT_FOUND
  }

  private fun remux(source: File, start: Long, dest: File): WritableMap {
    val extractor = MediaExtractor()
    var muxer: MediaMuxer? = null

    // Held open for as long as the extractor is reading through it. The
    // descriptor is the caller's to close, and closing it early would pull the
    // file out from under a rewrite that is still running.
    val stream = if (start > 0L) FileInputStream(source) else null

    try {
      if (stream != null) {
        extractor.setDataSource(stream.fd, start, source.length() - start)
      } else {
        extractor.setDataSource(source.absolutePath)
      }

      var declaredBuffer = 0
      var durationUs = 0L
      var rotation = 0
      var hasVideo = false
      val wanted = ArrayList<Int>()

      for (track in 0 until extractor.trackCount) {
        val format = extractor.getTrackFormat(track)
        val mime = format.getString(MediaFormat.KEY_MIME) ?: continue
        val video = mime.startsWith("video/")
        if (!video && !mime.startsWith("audio/")) continue

        if (video) hasVideo = true
        wanted.add(track)

        if (format.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE)) {
          declaredBuffer =
              maxOf(declaredBuffer, format.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE))
        }
        if (format.containsKey(MediaFormat.KEY_DURATION)) {
          durationUs = maxOf(durationUs, format.getLong(MediaFormat.KEY_DURATION))
        }
        if (video && format.containsKey(MediaFormat.KEY_ROTATION)) {
          rotation = format.getInteger(MediaFormat.KEY_ROTATION)
        }
      }

      if (!hasVideo) throw IllegalStateException("no video track")

      muxer = MediaMuxer(dest.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)

      // addTrack throws for a codec mp4 cannot hold -- AC3 audio being the one
      // that turns up in a broadcast stream. Letting that abort the whole
      // rewrite is deliberate: the alternative is an mp4 with no sound, and a
      // file that seeks slowly beats one that has lost half of itself.
      val outputFor = HashMap<Int, Int>()
      for (track in wanted) {
        outputFor[track] = muxer.addTrack(extractor.getTrackFormat(track))
        extractor.selectTrack(track)
      }

      if (rotation != 0) muxer.setOrientationHint(rotation)
      muxer.start()

      val buffer =
          ByteBuffer.allocate(
              if (declaredBuffer > 0) maxOf(declaredBuffer, MIN_BUFFER) else FALLBACK_BUFFER,
          )
      val info = MediaCodec.BufferInfo()

      // A stream cut out of a broadcast rarely starts at zero, and mp4 would
      // keep that offset as silence and a held frame at the front. Every
      // track is shifted by the same amount, so what was in sync stays in
      // sync.
      var startUs = -1L
      var samples = 0L
      var lastUs = 0L

      while (true) {
        val size = extractor.readSampleData(buffer, 0)
        if (size < 0) break

        val output = outputFor[extractor.sampleTrackIndex]
        if (output != null) {
          val time = extractor.sampleTime
          if (startUs < 0L && time >= 0L) startUs = time

          info.offset = 0
          info.size = size
          info.presentationTimeUs = if (time < 0L) 0L else time - startUs
          info.flags =
              if (extractor.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC != 0) {
                MediaCodec.BUFFER_FLAG_KEY_FRAME
              } else {
                0
              }
          muxer.writeSampleData(output, buffer, info)
          samples++
          lastUs = maxOf(lastUs, info.presentationTimeUs)
        }

        if (!extractor.advance()) break
      }

      if (samples == 0L) throw IllegalStateException("no samples")

      // The caller deletes the source once this returns, so a rewrite that
      // stopped early would take the only complete copy with it. A transport
      // stream damaged partway through reads as a clean end of file, and
      // there is otherwise nothing to tell that apart from a real one.
      //
      // The extractor's own duration is an estimate for this container, so
      // the bar is set low: this catches a rewrite that lost a large part of
      // the file, not one a second short.
      if (durationUs > 0L && lastUs < durationUs * 9L / 10L) {
        throw IllegalStateException("short: ${lastUs}us of ${durationUs}us")
      }

      muxer.stop()
      muxer.release()
      muxer = null

      if (!dest.isFile || dest.length() == 0L) {
        throw IllegalStateException("nothing written")
      }

      val facts = Arguments.createMap()
      facts.putBoolean("changed", true)
      facts.putString("path", dest.absolutePath)
      facts.putDouble("size", dest.length().toDouble())
      if (durationUs > 0L) facts.putDouble("durationMs", durationUs / 1000.0)
      return facts
    } finally {
      try {
        extractor.release()
      } catch (e: Exception) {
        // Releasing twice, or releasing one that never opened, is not worth
        // losing the real failure over.
      }
      try {
        muxer?.release()
      } catch (e: Exception) {
        // Same: a muxer that was never started throws on release.
      }
      try {
        stream?.close()
      } catch (e: Exception) {
        // Closed after the extractor, never before it.
      }
    }
  }

  private fun unchanged(): WritableMap {
    val facts = Arguments.createMap()
    facts.putBoolean("changed", false)
    return facts
  }

  companion object {
    const val NAME = "Repack"

    private const val ERR_FAILED = "failed"

    /** Transport stream packet length, and the byte each one opens with. */
    private const val PACKET = 188
    private const val SYNC = 0x47

    /** Answer from [transportStreamStart] when the file is not one. */
    private const val NOT_FOUND = -1L

    /**
     * How far in a stream is still looked for, and how many packets have to
     * line up before it counts. The one real prefix seen is 70 bytes; the
     * allowance is wide enough for anything of that kind and small enough
     * that ruling a file out stays a single short read.
     */
    private const val MAX_PREFIX = 64L * 1024L
    private const val PACKETS_TO_CONFIRM = 20

    /** One sample of 1080p fits comfortably; 4K keyframes need the headroom. */
    private const val MIN_BUFFER = 1 shl 20
    private const val FALLBACK_BUFFER = 8 shl 20
  }
}
