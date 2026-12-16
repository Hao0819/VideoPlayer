package com.junha.mediaplayer

import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.io.RandomAccessFile
import java.nio.ByteBuffer

/**
 * Repairs the two things Media3's mp4 writer gets wrong when it is handed a
 * transport stream, both of which stop the picture from being drawn.
 *
 * Only ever run on a file this app has just written. It reads and rewrites the
 * moov box, which the writer puts last, so nothing before it moves and every
 * sample offset in the file stays valid. A user's own file is never passed in.
 *
 * 1. The decoder configuration. A transport stream carries each video's SPS
 *    and PPS inside the stream rather than beside it, so the writer had
 *    nothing to put in avcC and wrote an empty one, with a level that was not
 *    the stream's. Hardware decoders are configured from that box, and the
 *    result played as green, broken pictures although every byte of video was
 *    there. The same parameter sets sit in the file's first sample, so they
 *    are read from there.
 *
 * 2. The sample durations. The first file with a repaired configuration still
 *    played green, and its decode times were nonsense: of 2343 frames, 1710
 *    were 9 ticks apart at a timescale of 90000 -- a tenth of a millisecond --
 *    and 505 were four frames apart, although the display times were an even
 *    3600 ticks apart and the total length was right. A player paces itself by
 *    those durations, so it saw thousands of frames all due at once and
 *    dropped them: the trace showed 90 to 99 frames dropped every few seconds,
 *    which is every frame. The decode times are rebuilt evenly from the
 *    display times.
 *
 * The second repair cannot move the picture in time: it keeps every display
 * time exactly as it was, and on a file whose decode times are already even it
 * computes the same numbers back.
 */
object Mp4Config {

  enum class Result {
    /** Nothing needed changing. */
    ALREADY_FINE,
    /** Something was wrong and has been written correctly. */
    REPAIRED,
    /** Something is wrong that this cannot put right. Do not keep the file. */
    UNFIXABLE,
  }

  /** What the sample timing needs, once it has been looked at. */
  private sealed interface Timing {
    /** Already evenly spaced. */
    object Fine : Timing
    /** Broken in a way this cannot put right. */
    object Impossible : Timing
    class Fix(val edits: List<Edit>) : Timing
  }

  /** A box to be replaced, and what to replace it with. */
  private class Edit(val at: Int, val oldSize: Int, val bytes: ByteArray) {
    val delta: Int
      get() = bytes.size - oldSize
  }

  fun repair(path: String): Result {
    RandomAccessFile(path, "rw").use { file ->
      val moovAt = findMoov(file) ?: return Result.UNFIXABLE
      val moovSize = (file.length() - moovAt).toInt()
      if (moovSize <= 8 || moovSize > MAX_MOOV) return Result.UNFIXABLE
      val moov = ByteArray(moovSize)
      file.seek(moovAt)
      file.readFully(moov)

      var trak = child(moov, 8, moov.size, "trak")
      while (trak >= 0) {
        val trakEnd = trak + u32(moov, trak)
        val mdia = child(moov, trak + 8, trakEnd, "mdia")
        val minf = if (mdia < 0) -1 else child(moov, mdia + 8, mdia + u32(moov, mdia), "minf")
        val stbl = if (minf < 0) -1 else child(moov, minf + 8, minf + u32(moov, minf), "stbl")
        val stsd = if (stbl < 0) -1 else child(moov, stbl + 8, stbl + u32(moov, stbl), "stsd")
        // Box header, then version and flags, then the entry count.
        val entry = if (stsd < 0) -1 else stsd + 16
        val codec = if (entry < 0) "" else type(moov, entry)

        if (codec == "avc1" || codec == "avc3" || codec == "hvc1" || codec == "hev1") {
          val config =
              when (codec) {
                "avc1", "avc3" -> avcConfig(file, moov, stbl, entry)
                else -> if (hevcConfigPresent(moov, entry)) null else return Result.UNFIXABLE
              }
          if (config == null && codec.startsWith("avc") && !avcConfigPresent(moov, entry)) {
            return Result.UNFIXABLE
          }

          val timing = evenDecodeTimes(moov, stbl)
          if (timing == Timing.Impossible) return Result.UNFIXABLE

          val edits = ArrayList<Edit>(3)
          if (config != null) edits.add(config)
          if (timing is Timing.Fix) edits.addAll(timing.edits)
          if (edits.isEmpty()) return Result.ALREADY_FINE

          val rebuilt = apply(moov, edits, intArrayOf(trak, mdia, minf, stbl), stsd, entry)
          // Never cut the file for a moov that does not describe itself.
          if (!consistent(rebuilt)) return Result.UNFIXABLE
          file.setLength(moovAt)
          file.seek(moovAt)
          file.write(rebuilt)
          return Result.REPAIRED
        }
        trak = child(moov, trakEnd, moov.size, "trak")
      }
      // No video track at all: nothing to repair, and nothing to draw either.
      return Result.ALREADY_FINE
    }
  }

  /**
   * Splice the replacements in and grow every box that contains them.
   *
   * Applied from the last offset backwards, so an earlier replacement cannot
   * move a later one. Containers all begin before the boxes they hold, so
   * their own offsets never move. [stsd] and [sampleEntry] hold the decoder
   * configuration only, so they grow by that one amount; the rest hold
   * everything that changed.
   */
  private fun apply(
      moov: ByteArray,
      edits: List<Edit>,
      containers: IntArray,
      stsd: Int,
      sampleEntry: Int,
  ): ByteArray {
    // Where the sample entry ends, before anything is moved. The timing tables
    // come after it in stbl, so "after the entry starts" is not "inside it":
    // counting those once made stsd and the entry claim to be larger than they
    // are, which no player will open.
    val entryEnd = sampleEntry + u32(moov, sampleEntry)
    var out = moov
    for (edit in edits.sortedByDescending { it.at }) {
      val next = ByteArray(out.size + edit.delta)
      System.arraycopy(out, 0, next, 0, edit.at)
      System.arraycopy(edit.bytes, 0, next, edit.at, edit.bytes.size)
      System.arraycopy(
          out,
          edit.at + edit.oldSize,
          next,
          edit.at + edit.bytes.size,
          out.size - edit.at - edit.oldSize,
      )
      out = next
    }

    val whole = edits.sumOf { it.delta }
    put32(out, 0, u32(out, 0) + whole)
    for (at in containers) put32(out, at, u32(out, at) + whole)

    // The decoder configuration is the one edit inside the sample entry.
    val inEntry =
        edits.filter { it.at >= sampleEntry && it.at < entryEnd }.sumOf { it.delta }
    if (inEntry != 0) {
      put32(out, stsd, u32(out, stsd) + inEntry)
      put32(out, sampleEntry, u32(out, sampleEntry) + inEntry)
      // Those two are inside stbl, which was already counted above, so the
      // containers must not be adjusted again here.
    }
    return out
  }

  // --- The decoder configuration ------------------------------------------

  private fun avcConfigPresent(moov: ByteArray, avc1: Int): Boolean {
    val avcC = child(moov, avc1 + 8 + VISUAL_ENTRY_FIELDS, avc1 + u32(moov, avc1), "avcC")
    if (avcC < 0) return false
    // numOfSequenceParameterSets: the low 5 bits of the byte after lengthSize.
    return u32(moov, avcC) > 14 && (moov[avcC + 8 + 5].toInt() and 31) > 0
  }

  /** A replacement avcC, or null when the one in the file is already good. */
  private fun avcConfig(
      file: RandomAccessFile,
      moov: ByteArray,
      stbl: Int,
      avc1: Int,
  ): Edit? {
    if (avcConfigPresent(moov, avc1)) return null
    val avcC = child(moov, avc1 + 8 + VISUAL_ENTRY_FIELDS, avc1 + u32(moov, avc1), "avcC")
    if (avcC < 0) return null

    val sets = firstParameterSets(file, moov, stbl) ?: return null
    val (sps, pps) = sets

    val box = ByteArrayOutputStream()
    DataOutputStream(box).use { out ->
      out.writeInt(8 + 6 + 2 + sps.size + 1 + 2 + pps.size)
      out.writeBytes("avcC")
      out.writeByte(1)
      out.writeByte(sps[1].toInt())
      out.writeByte(sps[2].toInt())
      out.writeByte(sps[3].toInt())
      out.writeByte(0xFF) // four-byte NAL lengths, as the samples are written
      out.writeByte(0xE1) // one SPS
      out.writeShort(sps.size)
      out.write(sps)
      out.writeByte(1) // one PPS
      out.writeShort(pps.size)
      out.write(pps)
    }
    return Edit(avcC, u32(moov, avcC), box.toByteArray())
  }

  /**
   * HEVC keeps its parameter sets in hvcC's arrays. Rebuilding one means
   * reading the profile, tier and level out of the SPS, which is not done
   * here, so an empty hvcC is reported rather than patched.
   */
  private fun hevcConfigPresent(moov: ByteArray, hvc1: Int): Boolean {
    val hvcC = child(moov, hvc1 + 8 + VISUAL_ENTRY_FIELDS, hvc1 + u32(moov, hvc1), "hvcC")
    if (hvcC < 0) return false
    // numOfArrays is the last byte of the 23-byte fixed part.
    if (u32(moov, hvcC) < 8 + 23) return false
    return (moov[hvcC + 8 + 22].toInt() and 0xFF) > 0
  }

  /** The first SPS and PPS of the file's first sample, length prefixes off. */
  private fun firstParameterSets(
      file: RandomAccessFile,
      moov: ByteArray,
      stbl: Int,
  ): Pair<ByteArray, ByteArray>? {
    val end = stbl + u32(moov, stbl)
    var wide = false
    var offsets = child(moov, stbl + 8, end, "stco")
    if (offsets < 0) {
      offsets = child(moov, stbl + 8, end, "co64")
      wide = true
    }
    val sizes = child(moov, stbl + 8, end, "stsz")
    if (offsets < 0 || sizes < 0) return null

    val firstAt =
        if (wide) ByteBuffer.wrap(moov, offsets + 16, 8).long
        else u32(moov, offsets + 16).toLong() and 0xFFFFFFFFL
    val fixed = u32(moov, sizes + 12)
    val firstSize = if (fixed != 0) fixed else u32(moov, sizes + 20)
    if (firstSize <= 0 ||
        firstSize > MAX_SAMPLE ||
        firstAt < 0 ||
        firstAt + firstSize > file.length()) {
      return null
    }

    val sample = ByteArray(firstSize)
    file.seek(firstAt)
    file.readFully(sample)

    var sps: ByteArray? = null
    var pps: ByteArray? = null
    var at = 0
    while (at + 5 <= sample.size) {
      val length = u32(sample, at)
      if (length <= 0 || at + 4 + length > sample.size) break
      when (sample[at + 4].toInt() and 31) {
        7 -> if (sps == null) sps = sample.copyOfRange(at + 4, at + 4 + length)
        8 -> if (pps == null) pps = sample.copyOfRange(at + 4, at + 4 + length)
      }
      at += 4 + length
    }
    val foundSps = sps
    val foundPps = pps
    return if (foundSps != null && foundSps.size >= 4 && foundPps != null) {
      Pair(foundSps, foundPps)
    } else {
      null
    }
  }

  // --- The sample durations -----------------------------------------------

  /**
   * Replacements for stts and ctts that put the decode times back on an even
   * spacing, or null when they are already even.
   *
   * Display times are kept to the tick. Each sample's decode time ends up at
   * or before its own display time, and they increase, which is all a decoder
   * is owed.
   */
  private fun evenDecodeTimes(moov: ByteArray, stbl: Int): Timing {
    val end = stbl + u32(moov, stbl)
    val sttsAt = child(moov, stbl + 8, end, "stts")
    if (sttsAt < 0) return Timing.Fine
    val cttsAt = child(moov, stbl + 8, end, "ctts")

    val decodeGaps = readTable(moov, sttsAt) ?: return Timing.Fine
    if (decodeGaps.isEmpty()) return Timing.Fine
    // No reordering means the decode times are the display times, and there is
    // nothing to tell a broken spacing from a deliberately uneven one.
    if (cttsAt < 0) return Timing.Fine
    val shifts = readTable(moov, cttsAt) ?: return Timing.Fine
    if (shifts.size != decodeGaps.size) return Timing.Fine

    val display = LongArray(decodeGaps.size)
    var clock = 0L
    for (i in decodeGaps.indices) {
      display[i] = clock + shifts[i]
      clock += decodeGaps[i]
    }

    val inOrder = display.clone()
    inOrder.sort()
    if (inOrder.size < 2) return Timing.Fine
    val displayGaps = LongArray(inOrder.size - 1) { inOrder[it + 1] - inOrder[it] }
    val typical = displayGaps.clone().also { it.sort() }[displayGaps.size / 2]
    if (typical <= 0) return Timing.Fine

    // Broken, and not merely variable: a quarter of the frames claim to be
    // less than a tenth of a frame apart.
    val tooClose = decodeGaps.count { it * 10 < typical }
    if (tooClose * 4 < decodeGaps.size) return Timing.Fine

    // stts carries no starting point: the first decode time is always 0. So
    // the decode times are the display times in order, moved back to begin
    // there, and each sample's own display time becomes its shift from that.
    val decode = LongArray(inOrder.size) { inOrder[it] - inOrder[0] }
    val newShifts = LongArray(display.size) { display[it] - decode[it] }
    // A shift cannot be negative in the form written here. It only could be if
    // the file began further into a picture group than its first display time
    // allows, and a file whose frames would all still be dropped is worse than
    // none.
    if (newShifts.any { it < 0 }) return Timing.Impossible

    val newGaps = LongArray(decode.size)
    for (i in 0 until decode.size - 1) newGaps[i] = decode[i + 1] - decode[i]
    // The last frame has no next one to measure against, so it takes whatever
    // keeps the track exactly as long as it was.
    val wasTotal = decodeGaps.sum()
    val last = wasTotal - decode[decode.size - 1]
    newGaps[decode.size - 1] = if (last > 0) last else typical
    if (newGaps.any { it <= 0 }) return Timing.Impossible

    return Timing.Fix(
        listOf(
            Edit(sttsAt, u32(moov, sttsAt), table("stts", newGaps)),
            Edit(cttsAt, u32(moov, cttsAt), table("ctts", newShifts)),
        )
    )
  }

  /** One value per sample, from a run-length table such as stts or ctts. */
  private fun readTable(moov: ByteArray, at: Int): LongArray? {
    val size = u32(moov, at)
    if (size < 16) return null
    val version = moov[at + 8].toInt()
    val entries = u32(moov, at + 12)
    if (entries < 0 || 16 + 8L * entries > size) return null

    var total = 0L
    for (i in 0 until entries) {
      total += u32(moov, at + 16 + 8 * i).toLong() and 0xFFFFFFFFL
      if (total > MAX_SAMPLES) return null
    }
    val values = LongArray(total.toInt())
    var k = 0
    for (i in 0 until entries) {
      val count = (u32(moov, at + 16 + 8 * i).toLong() and 0xFFFFFFFFL).toInt()
      val raw = u32(moov, at + 20 + 8 * i)
      // Version 1 of ctts is signed; everything else is not.
      val value = if (version == 1) raw.toLong() else raw.toLong() and 0xFFFFFFFFL
      for (n in 0 until count) values[k++] = value
    }
    return values
  }

  /** A run-length table box, version 0, from one value per sample. */
  private fun table(type: String, values: LongArray): ByteArray {
    val runs = ArrayList<LongArray>()
    for (value in values) {
      val last = runs.lastOrNull()
      if (last != null && last[1] == value) last[0]++ else runs.add(longArrayOf(1, value))
    }
    val box = ByteArrayOutputStream()
    DataOutputStream(box).use { out ->
      out.writeInt(16 + 8 * runs.size)
      out.writeBytes(type)
      out.writeInt(0) // version 0, no flags
      out.writeInt(runs.size)
      for (run in runs) {
        out.writeInt(run[0].toInt())
        out.writeInt(run[1].toInt())
      }
    }
    return box.toByteArray()
  }

  /**
   * Whether every box in [moov] holds exactly its children, down to the sample
   * entry. A wrong size anywhere is what makes a player refuse the file, so
   * this runs on the result before the original tail is thrown away.
   */
  private fun consistent(moov: ByteArray): Boolean {
    if (u32(moov, 0) != moov.size) return false
    return fills(moov, 0, 8) && everyTrack(moov)
  }

  private fun everyTrack(moov: ByteArray): Boolean {
    var trak = child(moov, 8, moov.size, "trak")
    while (trak >= 0) {
      var at = trak
      for (name in arrayOf("mdia", "minf", "stbl")) {
        if (!fills(moov, at, at + 8)) return false
        at = child(moov, at + 8, at + u32(moov, at), name)
        if (at < 0) return false
      }
      if (!fills(moov, at, at + 8)) return false // stbl
      val stsd = child(moov, at + 8, at + u32(moov, at), "stsd")
      if (stsd >= 0) {
        // The sample entries sit after the box header, version and count.
        if (!fills(moov, stsd, stsd + 16)) return false
        var entry = stsd + 16
        while (entry < stsd + u32(moov, stsd)) {
          val type = type(moov, entry)
          // A video entry has its fixed fields before its boxes.
          val inside =
              if (type == "avc1" || type == "avc3" || type == "hvc1" || type == "hev1") {
                entry + 8 + VISUAL_ENTRY_FIELDS
              } else {
                -1
              }
          if (inside >= 0 && !fills(moov, entry, inside)) return false
          entry += u32(moov, entry)
        }
      }
      trak = child(moov, trak + u32(moov, trak), moov.size, "trak")
    }
    return true
  }

  /** Whether the boxes from [start] to the end of the box at [box] add up. */
  private fun fills(bytes: ByteArray, box: Int, start: Int): Boolean {
    val end = box + u32(bytes, box)
    if (end > bytes.size) return false
    var at = start
    while (at + 8 <= end) {
      val size = u32(bytes, at)
      if (size < 8 || at + size > end) return false
      at += size
    }
    return at == end
  }

  // --- Reading the file's boxes -------------------------------------------

  /** Where moov starts, if it is the last box in the file. */
  private fun findMoov(file: RandomAccessFile): Long? {
    val length = file.length()
    val header = ByteArray(16)
    var at = 0L
    while (at + 8 <= length) {
      file.seek(at)
      file.readFully(header, 0, 8)
      var size = u32(header, 0).toLong() and 0xFFFFFFFFL
      if (size == 1L) {
        file.readFully(header, 8, 8)
        size = ByteBuffer.wrap(header, 8, 8).long
      }
      if (size == 0L) size = length - at
      if (size < 8) return null
      if (type(header, 0) == "moov") {
        // Only a moov that runs to the end can be cut off and written again.
        return if (at + size == length) at else null
      }
      at += size
    }
    return null
  }

  private fun child(bytes: ByteArray, start: Int, end: Int, type: String): Int {
    var at = start
    while (at + 8 <= end) {
      val size = u32(bytes, at)
      if (size < 8 || at + size > end) return -1
      if (type(bytes, at) == type) return at
      at += size
    }
    return -1
  }

  private fun type(bytes: ByteArray, at: Int): String =
      String(bytes, at + 4, 4, Charsets.ISO_8859_1)

  private fun u32(bytes: ByteArray, at: Int): Int =
      ((bytes[at].toInt() and 255) shl 24) or
          ((bytes[at + 1].toInt() and 255) shl 16) or
          ((bytes[at + 2].toInt() and 255) shl 8) or
          (bytes[at + 3].toInt() and 255)

  private fun put32(bytes: ByteArray, at: Int, value: Int) {
    bytes[at] = (value ushr 24).toByte()
    bytes[at + 1] = (value ushr 16).toByte()
    bytes[at + 2] = (value ushr 8).toByte()
    bytes[at + 3] = value.toByte()
  }

  /** What a visual sample entry holds before its child boxes begin. */
  private const val VISUAL_ENTRY_FIELDS = 78
  private const val MAX_MOOV = 64 * 1024 * 1024
  private const val MAX_SAMPLE = 32 * 1024 * 1024
  private const val MAX_SAMPLES = 4_000_000L
}
