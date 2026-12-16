package com.junha.mediaplayer

import android.net.Uri
import androidx.media3.common.C
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.extractor.Extractor
import androidx.media3.extractor.ExtractorInput
import androidx.media3.extractor.ExtractorOutput
import androidx.media3.extractor.ExtractorsFactory
import androidx.media3.extractor.PositionHolder
import androidx.media3.extractor.SeekMap
import androidx.media3.extractor.SeekPoint
import androidx.media3.extractor.TrackOutput
import androidx.media3.extractor.ts.TsExtractor

/**
 * Seeks a transport stream from a list of its keyframes ([TsIndex]) instead of
 * from ExoPlayer's estimate of where the time is.
 *
 * The stock TsExtractor seeks by binary search on the stream's clock and lands
 * on a byte; the picture can only start at the first keyframe after it, so it
 * starts after the target while the sound starts at the target. Here the seek
 * map names the keyframe at or before the target and its byte, so ExoPlayer
 * restarts reading there and decodes forward to the target exactly as it does
 * for an mp4.
 *
 * How it is wired, because the stock extractor has to be kept out of the way:
 *
 *  - The TsExtractor is still what reads the stream. It is only given a view
 *    of the input that reports no length. That stops it reading the duration
 *    off the end of the file and building its own binary-search seeker, which
 *    would otherwise take over after a seek and read from somewhere other than
 *    the byte this asks for.
 *  - The seek map it would have published is replaced by one built from the
 *    index, with the duration the index recorded.
 *  - A seek is passed down with the keyframe's own time rather than the
 *    target. The extractor numbers what it reads from the time it is given, and
 *    the first thing at that byte is the keyframe.
 *
 * Without an index every one of these is a pass-through and playback is what
 * it was. The index is built the first time a file is opened; playback waits
 * for it for up to 20 s, and past that starts without one.
 */
internal class IndexedTsExtractor(
    private val delegate: Extractor,
    private val index: TsIndex?,
) : Extractor {

  private var hidden: LengthHidden? = null

  override fun sniff(input: ExtractorInput): Boolean = delegate.sniff(input)

  override fun init(output: ExtractorOutput) {
    delegate.init(if (index == null) output else IndexedOutput(output, IndexSeekMap(index)))
  }

  override fun read(input: ExtractorInput, seekPosition: PositionHolder): Int {
    if (index == null) return delegate.read(input, seekPosition)
    val view = hidden?.takeIf { it.inner === input } ?: LengthHidden(input).also { hidden = it }
    return delegate.read(view, seekPosition)
  }

  override fun seek(position: Long, timeUs: Long) {
    val at = index?.indexOfPosition(position) ?: -1
    if (index != null && at >= 0) {
      FastSeek.note(
          "indexed seek: target ${timeUs / 1000} ms -> keyframe ${index.timesUs[at] / 1000} ms at byte $position")
      delegate.seek(position, index.timesUs[at])
    } else {
      delegate.seek(position, timeUs)
    }
  }

  override fun release() = delegate.release()

  override fun getUnderlyingImplementation(): Extractor = delegate.underlyingImplementation
}

/** An input that says it has no known length, and is the same input in every other way. */
private class LengthHidden(val inner: ExtractorInput) : ExtractorInput by inner {
  override fun getLength(): Long = C.LENGTH_UNSET.toLong()
}

private class IndexedOutput(private val inner: ExtractorOutput, private val map: SeekMap) :
    ExtractorOutput {
  override fun track(id: Int, type: Int): TrackOutput = inner.track(id, type)

  override fun endTracks() = inner.endTracks()

  override fun seekMap(seekMap: SeekMap) = inner.seekMap(map)
}

private class IndexSeekMap(private val index: TsIndex) : SeekMap {
  override fun isSeekable(): Boolean = true

  override fun getDurationUs(): Long = index.durationUs

  override fun getSeekPoints(timeUs: Long): SeekMap.SeekPoints {
    val at = index.floor(timeUs)
    val first = SeekPoint(index.timesUs[at], index.positions[at])
    if (at + 1 >= index.size) return SeekMap.SeekPoints(first)
    return SeekMap.SeekPoints(first, SeekPoint(index.timesUs[at + 1], index.positions[at + 1]))
  }
}

/** The extractors for one transport-stream file, with its index if it has one. */
internal class IndexedTsExtractors(private val path: String) : ExtractorsFactory {
  override fun createExtractors(): Array<Extractor> = createExtractors(Uri.EMPTY, emptyMap())

  override fun createExtractors(
      uri: Uri,
      responseHeaders: Map<String, List<String>>,
  ): Array<Extractor> {
    val index = TsIndexer.lookup(path)
    FastSeek.note(
        if (index != null) "ts index in use: ${index.size} keyframes" else "no ts index yet, building one")
    return DefaultExtractorsFactory().createExtractors(uri, responseHeaders)
        .map { if (it is TsExtractor) IndexedTsExtractor(it, index) else it }
        .toTypedArray()
  }
}
