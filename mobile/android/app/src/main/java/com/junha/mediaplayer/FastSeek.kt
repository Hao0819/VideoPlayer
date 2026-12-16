package com.junha.mediaplayer

import android.os.SystemClock
import android.util.Log
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.SeekParameters
import androidx.media3.exoplayer.analytics.AnalyticsListener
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
 * CLOSEST_SYNC stops at the nearest keyframe instead. The picture appears
 * immediately, and lands up to half a keyframe interval from where the thumb
 * was let go. Every phone player does it this way: a response that is always
 * immediate beats one that is always exact.
 *
 * react-native-video never sets these, which is why the default stood. It
 * does hand out the player, though, so nothing here is patched or forked.
 *
 * MPEG-TS files stay slow regardless. The format carries no index, so the
 * position has to be estimated from the bitrate and the stream scanned for a
 * sync point, and no seek mode avoids that.
 *
 * In a debug build the player is also timed, under the tag SeekTrace: which
 * decoder it opened, and how long each seek took to reach a ready state and
 * to put a first frame on screen. The report that the picture still lags after
 * this was in place could not be checked by reading code, and the numbers
 * settle it.
 */
object FastSeek : RNVExoplayerPlugin {
  private const val TAG = "SeekTrace"

  override fun onInstanceCreated(id: String, player: ExoPlayer) {
    player.setSeekParameters(SeekParameters.CLOSEST_SYNC)

    if (BuildConfig.DEBUG) {
      Log.i(TAG, "player created, seekParameters=${player.seekParameters}")
      val timer = SeekTimer(player)
      player.addListener(timer)
      player.addAnalyticsListener(timer)
    }
  }

  override fun onInstanceRemoved(id: String, player: ExoPlayer) {
    // Nothing is held: the player is read, set and let go in onInstanceCreated.
  }

  /** Debug only. Reads the player; changes nothing about how it plays. */
  private class SeekTimer(private val player: ExoPlayer) : Player.Listener, AnalyticsListener {
    private var seekStart = 0L
    private var waiting = false

    override fun onPositionDiscontinuity(
        oldPosition: Player.PositionInfo,
        newPosition: Player.PositionInfo,
        reason: Int,
    ) {
      if (reason == Player.DISCONTINUITY_REASON_SEEK) {
        seekStart = SystemClock.elapsedRealtime()
        waiting = true
        Log.i(
            TAG,
            "seek: from ${oldPosition.positionMs}ms to ${newPosition.positionMs}ms " +
                "(params=${player.seekParameters}, playWhenReady=${player.playWhenReady})",
        )
      } else if (reason == Player.DISCONTINUITY_REASON_SEEK_ADJUSTMENT) {
        Log.i(TAG, "seek adjusted to ${newPosition.positionMs}ms")
      }
    }

    override fun onPlaybackStateChanged(state: Int) {
      if (waiting && state == Player.STATE_READY) {
        Log.i(TAG, "ready ${SystemClock.elapsedRealtime() - seekStart}ms after the seek")
      }
    }

    override fun onRenderedFirstFrame() {
      if (waiting) {
        Log.i(TAG, "first frame ${SystemClock.elapsedRealtime() - seekStart}ms after the seek")
        waiting = false
      }
    }

    override fun onVideoDecoderInitialized(
        eventTime: AnalyticsListener.EventTime,
        decoderName: String,
        initializedTimestampMs: Long,
        initializationDurationMs: Long,
    ) {
      Log.i(TAG, "video decoder: $decoderName (opened in ${initializationDurationMs}ms)")
    }
  }
}
