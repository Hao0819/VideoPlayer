package com.junha.mediaplayer

import android.content.Context
import android.os.SystemClock
import androidx.media3.common.Format
import androidx.media3.exoplayer.DecoderReuseEvaluation
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.SeekParameters
import androidx.media3.exoplayer.analytics.AnalyticsListener
import androidx.media3.exoplayer.video.VideoFrameMetadataListener
import com.brentvatne.exoplayer.RNVExoplayerPlugin

/**
 * Makes dragging the progress bar answer at once.
 *
 * ExoPlayer seeks exactly by default -- SeekParameters.DEFAULT is EXACT -- so
 * it finds the keyframe before the requested position and decodes forward,
 * frame by frame, until it reaches it. Audio has a sync point almost
 * everywhere and starts immediately, so the sound arrives and the picture
 * follows later. That is the whole of the lag it was written to remove.
 *
 * CLOSEST_SYNC stops at the nearest keyframe instead -- but nearest can be one
 * AFTER the thumb. The trace showed it: a seek to 2215.8 s put up the picture
 * from 2223.1 s, a keyframe 7.3 s ahead, while the sound started at 2215.8 s.
 * The picture then sat frozen for 7.3 s until the sound reached it. That is
 * the "the sound is there but the picture is stuck" fault.
 *
 * So the tolerance is one-sided: a keyframe up to 3 s BEFORE the target may be
 * used, never one after. Sound and picture then start together, at most 3 s
 * early; when no keyframe is that close, the seek is exact, which costs the
 * decoding time it always did but never leaves them apart.
 *
 * react-native-video never sets these, which is why the default stood. It
 * does hand out the player, though, so nothing here is patched or forked.
 *
 * MPEG-TS files stay slow regardless. The format carries no index, so the
 * position has to be estimated from the bitrate and the stream scanned for a
 * sync point, and no seek mode avoids that.
 *
 * In a debug build the player is also timed: which decoder it opened, and how
 * long each seek took to reach a ready state and to put a first frame on
 * screen. The report that the picture still lags after this was in place could
 * not be checked by reading code, and the numbers settle it.
 *
 * They go to a file, not to logcat. The test device filters out what an app
 * writes there (see CrashLogger), so lines logged the ordinary way were never
 * seen. Read it back with:
 *   adb exec-out run-as com.junha.mediaplayer cat files/seektrace.txt
 */
object FastSeek : RNVExoplayerPlugin {
  private const val FILE_NAME = "seektrace.txt"

  /** How far before the thumb a keyframe may be and still be taken: 3 s. */
  private const val MAX_EARLY_US = 3_000_000L

  private var trace: File? = null

  /** Where the debug timing is written. Called once, before any player exists. */
  fun attach(context: Context) {
    trace = File(context.filesDir, FILE_NAME)
  }

  @Synchronized
  private fun note(line: String) {
    val file = trace ?: return
    try {
      val stamp = SimpleDateFormat("HH:mm:ss.SSS", Locale.US).format(Date())
      file.appendText("$stamp  $line\n")
    } catch (e: Exception) {
      // A trace that cannot be written must never cost the playback it is
      // watching.
    }
  }

  override fun onInstanceCreated(id: String, player: ExoPlayer) {
    player.setSeekParameters(SeekParameters(MAX_EARLY_US, 0L))

    if (BuildConfig.DEBUG) {
      note("player created, seekParameters=${player.seekParameters}")
      val timer = SeekTimer(player)
      player.addListener(timer)
      player.addAnalyticsListener(timer)
      player.setVideoFrameMetadataListener(timer)
    }
  }

  override fun onInstanceRemoved(id: String, player: ExoPlayer) {
    // Nothing is held: the player is read, set and let go in onInstanceCreated.
  }

  /** Debug only. Reads the player; changes nothing about how it plays. */
  private class SeekTimer(private val player: ExoPlayer) :
      Player.Listener, AnalyticsListener, VideoFrameMetadataListener {
    // Written on the app thread, read on the playback thread.
    @Volatile private var seekStart = 0L
    @Volatile private var waiting = false
    @Volatile private var framesLeft = 0
    @Volatile private var lastFrameAt = 0L

    /**
     * Every picture handed to the screen right after a seek: its time in the
     * video, and how long after the seek it went out. The first-frame event
     * only says that one picture arrived; a picture that arrives and then sits
     * for seconds, while the sound plays on, needs to see the ones that follow.
     * Only the first dozen are written, then any pause of over 250 ms.
     */
    override fun onVideoFrameAboutToBeRendered(
        presentationTimeUs: Long,
        releaseTimeNs: Long,
        format: Format,
        mediaFormat: android.media.MediaFormat?,
    ) {
      if (seekStart == 0L) return
      val now = SystemClock.elapsedRealtime()
      val gap = now - lastFrameAt
      lastFrameAt = now
      if (framesLeft > 0) {
        framesLeft -= 1
        note("  frame pts=${presentationTimeUs / 1000}ms at +${now - seekStart}ms")
      } else if (gap > 250) {
        note("  frame pts=${presentationTimeUs / 1000}ms at +${now - seekStart}ms (${gap}ms after the one before)")
      }
    }

    override fun onPositionDiscontinuity(
        oldPosition: Player.PositionInfo,
        newPosition: Player.PositionInfo,
        reason: Int,
    ) {
      if (reason == Player.DISCONTINUITY_REASON_SEEK) {
        seekStart = SystemClock.elapsedRealtime()
        lastFrameAt = seekStart
        framesLeft = 12
        waiting = true
        note(
            "seek: from ${oldPosition.positionMs}ms to ${newPosition.positionMs}ms " +
                "(params=${player.seekParameters}, playWhenReady=${player.playWhenReady})",
        )
      } else if (reason == Player.DISCONTINUITY_REASON_SEEK_ADJUSTMENT) {
        note("seek adjusted to ${newPosition.positionMs}ms")
      }
    }

    override fun onPlaybackStateChanged(state: Int) {
      if (waiting && state == Player.STATE_READY) {
        note("ready ${SystemClock.elapsedRealtime() - seekStart}ms after the seek")
      }
    }

    override fun onRenderedFirstFrame() {
      if (waiting) {
        note("first frame ${SystemClock.elapsedRealtime() - seekStart}ms after the seek")
        waiting = false
      }
    }

    override fun onVideoDecoderInitialized(
        eventTime: AnalyticsListener.EventTime,
        decoderName: String,
        initializedTimestampMs: Long,
        initializationDurationMs: Long,
    ) {
      note("video decoder: $decoderName (opened in ${initializationDurationMs}ms)")
    }

    override fun onVideoInputFormatChanged(
        eventTime: AnalyticsListener.EventTime,
        format: Format,
        decoderReuseEvaluation: DecoderReuseEvaluation?,
    ) {
      note(
          "video format: ${format.sampleMimeType} ${format.codecs} " +
              "${format.width}x${format.height} ${format.frameRate}fps",
      )
    }

    override fun onDroppedVideoFrames(
        eventTime: AnalyticsListener.EventTime,
        droppedFrames: Int,
        elapsedMs: Long,
    ) {
      note("dropped $droppedFrames frames in ${elapsedMs}ms")
    }
  }
}
