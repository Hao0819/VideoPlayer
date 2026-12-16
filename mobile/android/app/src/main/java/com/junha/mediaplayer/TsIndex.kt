package com.junha.mediaplayer

import android.content.Context
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.io.RandomAccessFile

/**
 * Where the keyframes of a transport stream are: for each, the time it is
 * shown and the byte offset of the packet it starts in.
 *
 * A transport stream has no table of contents. To seek, ExoPlayer estimates a
 * byte position from the time, lands there, and the picture can only start at
 * the first keyframe after that point -- 2.5 to 7.6 s past the target in the
 * trace, with the sound already playing from the target. Given this list, a
 * seek can start at the keyframe before the target and decode forward to it,
 * the way it does for an mp4, so picture and sound arrive together.
 *
 * Built by reading the whole file once (see [TsIndexer.scan]) and kept beside
 * the app's other files; the stream is never changed.
 *
 * Times are in the timeline ExoPlayer's TsExtractor produces: the first
 * timestamp in the stream is 0.
 */
class TsIndex(
    val fileLength: Long,
    val durationUs: Long,
    val timesUs: LongArray,
    val positions: LongArray,
) {
  val size: Int
    get() = timesUs.size

  /** The last keyframe at or before [timeUs], or the first one if there is none. */
  fun floor(timeUs: Long): Int {
    var low = 0
    var high = size - 1
    var found = 0
    while (low <= high) {
      val mid = (low + high) ushr 1
      if (timesUs[mid] <= timeUs) {
        found = mid
        low = mid + 1
      } else {
        high = mid - 1
      }
    }
    return found
  }

  /** The entry that starts at exactly this byte, or -1. */
  fun indexOfPosition(position: Long): Int {
    val at = java.util.Arrays.binarySearch(positions, position)
    return if (at >= 0) at else -1
  }
}

object TsIndexer {
  private const val PACKET = 188
  private const val SYNC: Byte = 0x47
  private const val CHUNK = 4 * 1024 * 1024
  /** Enough after a packet to check that the next two start where they should. */
  private const val LOOK = PACKET * 3 + 1
  private const val MAGIC = 0x54534958
  private const val VERSION = 1
  private const val MAX_ENTRIES = 1_000_000
  /** How much junk may sit in front of the first packet. */
  private const val JUNK_LIMIT = 2000
  /** The longest playback is held up for a first scan. */
  private const val WAIT_MS = 20_000L
  /** One 30 fps frame in 90 kHz ticks: the last frame lasts a while too. */
  private const val FRAME_TICKS = 3000L
  private const val WRAP = 1L shl 33

  private var dir: File? = null
  private val running = HashSet<String>()

  fun attach(context: Context) {
    dir = File(context.filesDir, "tsindex")
  }

  /**
   * Whether the file's bytes are an MPEG transport stream, whatever it is
   * called. One file in the library is a transport stream named .mp4, and the
   * import cannot always tell from a name, so this looks: a 0x47 at the start
   * of five packets in a row, allowing a little junk before the first.
   */
  fun looksLikeTransportStream(path: String): Boolean {
    return try {
      RandomAccessFile(path, "r").use { file ->
        val head = ByteArray(JUNK_LIMIT + PACKET * 5)
        val read = file.read(head)
        for (start in 0 until minOf(JUNK_LIMIT, read - PACKET * 5 + 1)) {
          var run = true
          for (k in 0 until 5) if (head[start + k * PACKET] != SYNC) run = false
          if (run) return@use true
        }
        false
      }
    } catch (e: Exception) {
      false
    }
  }

  /**
   * The index for this file, building it if there is none yet.
   *
   * Called on the player's loading thread, before anything is read, so waiting
   * here delays the start of playback and nothing else. A 4.4 GB file took 7.8 s
   * to scan on the test phone, a short one under a second. The wait is capped:
   * past [WAIT_MS] playback starts without an index (the old way of seeking)
   * and the scan carries on in the background for the next open.
   */
  fun lookup(path: String): TsIndex? {
    val folder = dir ?: return null
    val file = File(path)
    val store = File(folder, file.name + ".idx")
    load(store, file.length())?.let {
      return it
    }
    val alreadyRunning = synchronized(running) { !running.add(path) }
    if (alreadyRunning) return null
    val worker =
        Thread(
            {
              val started = System.currentTimeMillis()
              try {
                val built = scan(file)
                if (built != null) {
                  save(store, built)
                  FastSeek.note(
                      "ts index built for ${file.name}: ${built.size} keyframes, " +
                          "${built.durationUs / 1000} ms, took ${System.currentTimeMillis() - started} ms")
                } else {
                  FastSeek.note("ts index: ${file.name} could not be indexed")
                }
              } catch (e: Exception) {
                FastSeek.note("ts index failed: $e")
              } finally {
                synchronized(running) { running.remove(path) }
              }
            },
            "ts-index")
    worker.isDaemon = true
    worker.start()
    try {
      worker.join(WAIT_MS)
    } catch (e: InterruptedException) {
      Thread.currentThread().interrupt()
      return null
    }
    return load(store, file.length())
  }

  /**
   * Read the whole file once and note every keyframe. Null when the file is
   * not a stream this can index.
   *
   * A keyframe is a video packet that starts a PES packet and either carries
   * the random-access flag or opens with a parameter set or IDR picture.
   * Only those first packets are looked at, so the work is mostly reading.
   *
   * The file can have junk in front of it or a few stray bytes in the middle
   * (both are in this library), so a packet that does not start with 0x47
   * sends the scan looking for the next place where three in a row do.
   */
  fun scan(file: File): TsIndex? {
    RandomAccessFile(file, "r").use { input ->
      val length = input.length()
      val buf = ByteArray(CHUNK)
      var bufStart = 0L
      var bufLen = 0
      var eof = false
      var p = 0L
      var synced = false
      var firstPacket = -1L

      var pmtPid = -1
      var videoPid = -1
      var hevc = false
      val audioPids = HashSet<Int>()

      var base = -1L
      var wraps = 0L
      var lastPts = -1L
      var maxVideo = -1L

      var times = LongArray(1024)
      var positions = LongArray(1024)
      var count = 0

      while (true) {
        var rel = (p - bufStart).toInt()
        if (!eof && bufLen - rel < LOOK) {
          System.arraycopy(buf, rel, buf, 0, bufLen - rel)
          bufStart += rel
          bufLen -= rel
          rel = 0
          input.seek(bufStart + bufLen)
          val n = input.read(buf, bufLen, buf.size - bufLen)
          if (n <= 0) eof = true else bufLen += n
          continue
        }
        if (bufLen - rel < PACKET) break

        if (!synced || buf[rel] != SYNC) {
          var q = rel + (if (synced) 1 else 0)
          val limit = bufLen - PACKET
          while (q <= limit && !inSync(buf, q, bufLen)) q++
          if (q <= limit) {
            p = bufStart + q
            synced = true
            if (firstPacket < 0) firstPacket = p
          } else {
            p = bufStart + limit + 1
            synced = false
          }
          continue
        }

        val b1 = buf[rel + 1].toInt()
        val pid = ((b1 and 0x1F) shl 8) or (buf[rel + 2].toInt() and 0xFF)
        val unitStart = (b1 and 0x40) != 0
        val adaptation = (buf[rel + 3].toInt() shr 4) and 3
        var o = rel + 4
        var randomAccess = false
        if ((adaptation and 2) != 0) {
          val adaptLength = buf[o].toInt() and 0xFF
          if (adaptLength > 0 && o + 1 < rel + PACKET) {
            randomAccess = (buf[o + 1].toInt() and 0x40) != 0
          }
          o += 1 + adaptLength
        }
        val end = rel + PACKET

        if ((adaptation and 1) != 0 && unitStart && o < end) {
          if (pid == 0 && pmtPid < 0) {
            pmtPid = readPat(buf, o, end)
          } else if (pid == pmtPid && videoPid < 0) {
            val found = readPmt(buf, o, end, audioPids)
            if (found != null) {
              videoPid = found.first
              hevc = found.second
            }
          } else if ((pid == videoPid || pid in audioPids) && o + 14 <= end) {
            val pts = readPts(buf, o)
            if (pts >= 0) {
              if (lastPts >= 0 && pts + (WRAP / 2) < lastPts) wraps++
              lastPts = pts
              val unwrapped = pts + wraps * WRAP
              if (base < 0) base = unwrapped
              if (pid == videoPid) {
                if (unwrapped > maxVideo) maxVideo = unwrapped
                val es = o + 9 + (buf[o + 8].toInt() and 0xFF)
                val key = randomAccess || (es < end && startsKeyframe(buf, es, end, hevc))
                if (key && count < MAX_ENTRIES) {
                  val timeUs = (unwrapped - base) * 1_000_000L / 90_000L
                  if (count == 0 || timeUs > times[count - 1]) {
                    if (count == times.size) {
                      times = times.copyOf(count * 2)
                      positions = positions.copyOf(count * 2)
                    }
                    times[count] = timeUs
                    positions[count] = bufStart + rel
                    count++
                  }
                }
              }
            }
          }
        }
        p += PACKET
      }

      if (videoPid < 0 || base < 0 || count < 2 || firstPacket < 0) return null

      // A seek to before the first keyframe starts from the very beginning.
      var outTimes = times.copyOf(count)
      var outPositions = positions.copyOf(count)
      if (outTimes[0] > 0) {
        outTimes = longArrayOf(0L) + outTimes
        outPositions = longArrayOf(firstPacket) + outPositions
      }
      val duration = (maxVideo - base + FRAME_TICKS) * 1_000_000L / 90_000L
      return TsIndex(length, duration, outTimes, outPositions)
    }
  }

  private fun inSync(buf: ByteArray, at: Int, bufLen: Int): Boolean =
      buf[at] == SYNC &&
          (at + PACKET >= bufLen || buf[at + PACKET] == SYNC) &&
          (at + 2 * PACKET >= bufLen || buf[at + 2 * PACKET] == SYNC)

  /** The PMT's PID from a PAT that starts at [o], or -1. */
  private fun readPat(buf: ByteArray, o: Int, end: Int): Int {
    val body = o + 1 + (buf[o].toInt() and 0xFF)
    if (body + 12 > end || buf[body].toInt() != 0) return -1
    val sectionLength = ((buf[body + 1].toInt() and 0xF) shl 8) or (buf[body + 2].toInt() and 0xFF)
    var entry = body + 8
    val stop = minOf(body + 3 + sectionLength - 4, end - 4)
    while (entry + 4 <= stop) {
      val program = ((buf[entry].toInt() and 0xFF) shl 8) or (buf[entry + 1].toInt() and 0xFF)
      if (program != 0) {
        return ((buf[entry + 2].toInt() and 0x1F) shl 8) or (buf[entry + 3].toInt() and 0xFF)
      }
      entry += 4
    }
    return -1
  }

  /**
   * The video PID and whether it is HEVC, from a PMT that starts at [o];
   * the audio PIDs are added to [audio]. Null if there is no H.264 or HEVC.
   */
  private fun readPmt(buf: ByteArray, o: Int, end: Int, audio: MutableSet<Int>): Pair<Int, Boolean>? {
    val body = o + 1 + (buf[o].toInt() and 0xFF)
    if (body + 12 > end || buf[body].toInt() != 2) return null
    val sectionLength = ((buf[body + 1].toInt() and 0xF) shl 8) or (buf[body + 2].toInt() and 0xFF)
    val infoLength = ((buf[body + 10].toInt() and 0xF) shl 8) or (buf[body + 11].toInt() and 0xFF)
    var entry = body + 12 + infoLength
    val stop = minOf(body + 3 + sectionLength - 4, end)
    var video = -1
    var isHevc = false
    while (entry + 5 <= stop) {
      val type = buf[entry].toInt() and 0xFF
      val pid = ((buf[entry + 1].toInt() and 0x1F) shl 8) or (buf[entry + 2].toInt() and 0xFF)
      when (type) {
        0x1B, 0x24 ->
            if (video < 0) {
              video = pid
              isHevc = type == 0x24
            }
        0x03, 0x04, 0x0F, 0x11, 0x81, 0x87 -> audio.add(pid)
      }
      entry += 5 + (((buf[entry + 3].toInt() and 0xF) shl 8) or (buf[entry + 4].toInt() and 0xFF))
    }
    return if (video >= 0) Pair(video, isHevc) else null
  }

  /** The 33-bit PTS of the PES header that starts at [o], or -1 if it has none. */
  private fun readPts(buf: ByteArray, o: Int): Long {
    if (buf[o].toInt() != 0 || buf[o + 1].toInt() != 0 || buf[o + 2].toInt() != 1) return -1
    if (((buf[o + 7].toInt() shr 6) and 3) < 2) return -1
    return ((buf[o + 9].toLong() and 0x0E) shl 29) or
        ((buf[o + 10].toLong() and 0xFF) shl 22) or
        ((buf[o + 11].toLong() and 0xFE) shl 14) or
        ((buf[o + 12].toLong() and 0xFF) shl 7) or
        ((buf[o + 13].toLong() and 0xFE) shr 1)
  }

  /** Whether the first NAL units in [from, to) open a keyframe. */
  private fun startsKeyframe(buf: ByteArray, from: Int, to: Int, hevc: Boolean): Boolean {
    var i = from
    while (i + 3 < to) {
      if (buf[i].toInt() == 0 && buf[i + 1].toInt() == 0 && buf[i + 2].toInt() == 1) {
        val header = buf[i + 3].toInt() and 0xFF
        if (!hevc) {
          val type = header and 31
          if (type == 5 || type == 7) return true
          if (type == 1) return false
        } else {
          val type = (header shr 1) and 63
          if (type in 16..21 || type in 32..34) return true
          if (type < 16) return false
        }
        i += 3
      } else {
        i++
      }
    }
    return false
  }

  // --- Storage -------------------------------------------------------------

  /** The saved index, if there is one and it was built from a file this long. */
  fun load(store: File, fileLength: Long): TsIndex? {
    if (!store.isFile) return null
    return try {
      DataInputStream(BufferedInputStream(store.inputStream())).use { input ->
        if (input.readInt() != MAGIC || input.readInt() != VERSION) return null
        val length = input.readLong()
        if (length != fileLength) return null
        val duration = input.readLong()
        val count = input.readInt()
        if (count < 2 || count > MAX_ENTRIES + 1) return null
        val times = LongArray(count) { input.readLong() }
        val positions = LongArray(count) { input.readLong() }
        TsIndex(length, duration, times, positions)
      }
    } catch (e: Exception) {
      null
    }
  }

  fun save(store: File, index: TsIndex) {
    store.parentFile?.mkdirs()
    val temporary = File(store.path + ".tmp")
    DataOutputStream(BufferedOutputStream(temporary.outputStream())).use { out ->
      out.writeInt(MAGIC)
      out.writeInt(VERSION)
      out.writeLong(index.fileLength)
      out.writeLong(index.durationUs)
      out.writeInt(index.size)
      for (t in index.timesUs) out.writeLong(t)
      for (p in index.positions) out.writeLong(p)
    }
    // Renamed into place so a half-written file is never read.
    if (!temporary.renameTo(store)) temporary.delete()
  }
}
