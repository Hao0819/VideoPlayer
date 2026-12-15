package com.junha.mediaplayer

import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.SeekParameters
import com.brentvatne.exoplayer.RNVExoplayerPlugin

/**
 * Makes dragging the progress bar answer at once.
 *
 * ExoPlayer seeks exactly by default -- SeekParameters.DEFAULT is EXACT -- so
 * it finds the keyframe before the requested position and decodes forward,
 * frame by frame, until it reaches it. Audio has a sync point almost
 * everywhere and starts immediately, so the sound arrives and the picture
 * follows one to three seconds later. That is the whole of the lag.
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
 */
object FastSeek : RNVExoplayerPlugin {
  override fun onInstanceCreated(id: String, player: ExoPlayer) {
    player.setSeekParameters(SeekParameters.CLOSEST_SYNC)
  }

  override fun onInstanceRemoved(id: String, player: ExoPlayer) {
    // Nothing is held: the player is read, set and let go in onInstanceCreated.
  }
}
