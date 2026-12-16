package com.junha.mediaplayer

import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.io.RandomAccessFile
import java.nio.ByteBuffer

/**
 * Puts the decoder configuration back into an mp4 that was written without one.
 *
 * Why this exists: a transport stream carries each video's SPS and PPS inside
 * the stream, not beside it. Media3's mp4 writer, given such a stream, wrote
 * an avcC box with no SPS and no PPS in it (and a level that was not the
 * stream's: 1.3 for a picture the stream called 3.2). Hardware decoders are
 * configured from that box, and on the test device an mp4 made that way played
 * as green, broken pictures although every byte of the video was there.
 *
 * The same SPS and PPS are in the first sample of the file, so they are read
 * from there and written into avcC. Only the moov box changes. It is the last
 * box in the file (what the muxer writes), and everything before it -- every
 * offset the sample tables hold -- stays where it is, so the fix is to cut the
 * file at moov and write a longer one. Only ever run on the file this app has
 * just created, never on a user's file.
 */
object Mp4Config {

  enum class Result {
    /** The configuration was already there; nothing was changed. */
    ALREADY_FINE,
    /** The configuration was missing and has been written. */
    REPAIRED,
    /** It is missing and this cannot supply it. Do not keep the file. */
    UNFIXABLE,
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
        if (stsd >= 0) {
          // header, version and flags, entry count
          val entry = stsd + 16
          when (type(moov, entry)) {
            "avc1", "avc3" -> return repairAvc(file, moov, moovAt, trak, mdia, minf, stbl, stsd, entry)
            "hvc1", "hev1" -> return checkHevc(moov, entry)
          }
        }
        trak = child(moov, trakEnd, moov.size, "trak")
      }
      // No video track: nothing to repair, and nothing the player will draw.
      return Result.ALREADY_FINE
    }
  }

  private fun repairAvc(
      file: RandomAccessFile,
      moov: ByteArray,
      moovAt: Long,
      trak: Int,
      mdia: Int,
      minf: Int,
      stbl: Int,
      stsd: Int,
      avc1: Int,
  ): Result {
    val avc1End = avc1 + u32(moov, avc1)
    val avcC = child(moov, avc1 + 8 + VISUAL_ENTRY_FIELDS, avc1End, "avcC")
    if (avcC < 0) return Result.UNFIXABLE

    // numOfSequenceParameterSets: low 5 bits of the byte after the length size.
    val config = avcC + 8
    val hasSps = u32(moov, avcC) > 14 && (moov[config + 5].toInt() and 31) > 0
    if (hasSps) return Result.ALREADY_FINE

    val (sps, pps) = firstParameterSets(file, moov, stbl) ?: return Result.UNFIXABLE

    val box = ByteArrayOutputStream()
    DataOutputStream(box).use { out ->
      out.writeInt(8 + 6 + 2 + sps.size + 1 + 2 + pps.size)
      out.writeBytes("avcC")
      out.writeByte(1)
      out.writeByte(sps[1].toInt())
      out.writeByte(sps[2].toInt())
      out.writeByte(sps[3].toInt())
      out.writeByte(0xFF) // four-byte NAL lengths
      out.writeByte(0xE1) // one SPS
      out.writeShort(sps.size)
      out.write(sps)
      out.writeByte(1) // one PPS
      out.writeShort(pps.size)
      out.write(pps)
    }
    val replacement = box.toByteArray()

    val oldSize = u32(moov, avcC)
    val delta = replacement.size - oldSize
    val rebuilt = ByteArray(moov.size + delta)
    System.arraycopy(moov, 0, rebuilt, 0, avcC)
    System.arraycopy(replacement, 0, rebuilt, avcC, replacement.size)
    System.arraycopy(
        moov, avcC + oldSize, rebuilt, avcC + replacement.size, moov.size - avcC - oldSize)

    // Every box that holds the avcC grows by the same amount.
    for (at in intArrayOf(0, trak, mdia, minf, stbl, stsd, avc1)) {
      put32(rebuilt, at, u32(rebuilt, at) + delta)
    }

    file.setLength(moovAt)
    file.seek(moovAt)
    file.write(rebuilt)
    return Result.REPAIRED
  }

  /**
   * HEVC keeps its parameter sets in hvcC arrays. Rebuilding those means
   * reading the profile, tier and level out of the SPS, which is not done
   * here, so an hvcC with no arrays is reported rather than patched.
   */
  private fun checkHevc(moov: ByteArray, hvc1: Int): Result {
    val end = hvc1 + u32(moov, hvc1)
    val hvcC = child(moov, hvc1 + 8 + VISUAL_ENTRY_FIELDS, end, "hvcC")
    if (hvcC < 0) return Result.UNFIXABLE
    // numOfArrays is the last byte of the 23-byte fixed part.
    val arrays = if (u32(moov, hvcC) >= 8 + 23) moov[hvcC + 8 + 22].toInt() and 0xFF else 0
    return if (arrays > 0) Result.ALREADY_FINE else Result.UNFIXABLE
  }

  /** The first SPS and PPS of the first sample, without their length prefix. */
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
    if (firstSize <= 0 || firstSize > MAX_SAMPLE || firstAt < 0 || firstAt + firstSize > file.length()) {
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
    return if (sps != null && sps.size >= 4 && pps != null) Pair(sps, pps) else null
  }

  /** Where the moov box starts, if it is the last box in the file. */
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
        // Only a moov that runs to the end of the file can be cut and rewritten.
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
      if (size < 8) return -1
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
}
