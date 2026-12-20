package com.junha.mediaplayer

import android.net.Uri
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableArray
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.util.zip.ZipInputStream

/**
 * Unpacks a zip so the pictures and videos inside it can be imported.
 *
 * java.util.zip is part of Android, so this needs no dependency. What it
 * cannot do is read an encrypted archive, and it says so rather than
 * stopping half way.
 *
 * An archive inside an archive is opened too, down to [MAX_DEPTH]. That is
 * what a zip of zips -- one per episode, say -- needs to be good for
 * anything: without it the inner archives were counted as "not a picture or
 * a video" and thrown away with everything in them.
 */
class ZipModule(context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  override fun getName(): String = NAME

  /** Extensions worth taking out. Everything else in the archive is left. */
  private val mediaExtensions =
      setOf(
          "jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "avif", "bmp",
          "tif", "tiff",
          "mp4", "mov", "mkv", "webm", "3gp", "3g2", "avi", "mpg", "mpeg",
          "ts", "m4v", "wmv", "flv",
      )

  /**
   * Extensions opened rather than taken out.
   *
   * Only zip, which is also the only kind of archive the app accepts being
   * handed in the first place. A rar or a 7z inside a zip is left where it
   * is, because java.util.zip cannot read either and adding a library that
   * can is a different piece of work.
   */
  private val archiveExtensions = setOf("zip")

  /**
   * What one extraction has produced so far, carried down through nesting.
   *
   * [index] is shared by every level, so no two entries anywhere in the tree
   * can be written to the same path, however the archives name them.
   */
  private class Tally {
    var skipped = 0
    var failed = 0
    var index = 0
    /** Bytes still allowed on disk. See [startingBudget]. */
    var budget = 0L
    /** Whether the budget, rather than a bad entry, is what stopped it. */
    var outOfSpace = false
  }

  /**
   * A file name that cannot escape anywhere.
   *
   * An entry may be called ../../somewhere/else, and writing to the path an
   * archive asks for is how this kind of feature becomes a way to overwrite
   * files elsewhere on the device. Nothing here writes to an entry's path:
   * the name is reduced to its last segment, stripped to characters that
   * cannot mean anything to a file system, and used under a destination this
   * code chose. Traversal is not checked for, it is impossible to express.
   */
  private fun safeName(entryName: String): String {
    val base = entryName.substringAfterLast('/').substringAfterLast('\\')
    val cleaned = base.replace(Regex("[^A-Za-z0-9._-]"), "_").trimStart('.')
    if (cleaned.isBlank() || cleaned.all { it == '.' || it == '_' }) return "file"

    // Shortened from the front, never the end. Truncating the whole string
    // would cut the extension off a long name, and the extension is what
    // decides whether this is media at all -- so a legitimate photo with a
    // very long name would have been dropped as though it were a text file.
    val extension = cleaned.substringAfterLast('.', "")
    val stem = cleaned.substringBeforeLast('.', cleaned).take(60)
    return if (extension.isEmpty()) stem else "$stem.$extension"
  }

  /**
   * A folder name out of a path segment, or null when there is nothing left.
   *
   * Looser than [safeName], which has to produce something a file system
   * will accept. A folder here is a row in a table, so it keeps the name the
   * archive gave it -- Chinese, spaces, brackets and all -- and only loses
   * the characters that cannot be drawn and any length nobody would read.
   */
  private fun folderName(segment: String): String? {
    val cleaned = segment.filter { it.code >= 0x20 }.trim().take(60)
    return cleaned.ifBlank { null }
  }

  /** What the archive at [uri] is called, without its extension. */
  private fun archiveName(uri: Uri): String? {
    val display =
        try {
          reactApplicationContext.contentResolver
              .query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
              ?.use { cursor -> if (cursor.moveToFirst()) cursor.getString(0) else null }
        } catch (e: Exception) {
          null
        }
    val name = display ?: uri.lastPathSegment ?: return null
    return folderName(name.substringBeforeLast('.', name))
  }

  private fun mimeFor(extension: String): String =
      MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension)
          ?: if (extension in setOf("mp4", "mov", "mkv", "webm", "3gp", "avi")) {
            "video/mp4"
          } else {
            "image/jpeg"
          }

  /**
   * How many bytes this extraction may write, from what the disk has spare.
   *
   * A zip says nothing trustworthy about how much it will become. Entries
   * streamed with a data descriptor report a size of -1, so there is no
   * ratio to check against, and an archive built to expand a thousandfold is
   * a known thing -- a few hundred kilobytes that unpacks into more than any
   * phone holds. Recursion is what makes that reachable here, so it comes
   * with a ceiling.
   *
   * The ceiling is the free space less a reserve, because that is the limit
   * that actually matters: an honest 60 GB archive of films and an archive
   * built to be a weapon both end with a phone that cannot write anything,
   * and neither should be allowed to get there. Filling the disk and letting
   * the writes fail would work out roughly the same way, except with nothing
   * left over for the system to keep running on.
   */
  private fun startingBudget(target: File): Long =
      (target.usableSpace - RESERVE_BYTES).coerceAtLeast(0L)

  /**
   * Copy one entry out, giving up if it would take more room than is left.
   *
   * Entry by entry rather than all at once: the whole point is to stop
   * before the disk is full, and the size an entry claims cannot be relied
   * on to decide that in advance.
   */
  private fun copyWithin(source: InputStream, out: File, tally: Tally) {
    FileOutputStream(out).use { sink ->
      val buffer = ByteArray(64 * 1024)
      while (true) {
        val read = source.read(buffer)
        if (read < 0) break
        if (read == 0) continue

        tally.budget -= read
        if (tally.budget < 0) {
          tally.outOfSpace = true
          throw IOException("Not enough room left to unpack this")
        }
        sink.write(buffer, 0, read)
      }
    }
  }

  /**
   * Where an entry sits in the archive, for putting things in order later.
   *
   * The entry's own name, folders and all, under the names of the archives
   * it is nested in: season/ep2.zip/01.jpg. Only ever compared, never used
   * as a path, so it keeps its separators and whatever else the archive
   * chose to call things.
   *
   * [safeName] cannot do this job: it throws away everything but the last
   * segment, which is the right answer for a file name and the wrong one
   * here. Sorting on that alone put page 1 of every episode before page 2 of
   * any of them, since every episode calls its first page the same thing.
   */
  private fun sortName(prefix: String, entryName: String): String =
      prefix + entryName.replace('\\', '/')

  /**
   * Walk one archive, writing its media into [target] and opening any
   * archive it holds.
   *
   * An inner archive is written out whole before being read, because
   * ZipInputStream reads in one pass: there is no stepping into an entry
   * while the stream around it is still being walked. It is deleted as soon
   * as its contents are out, so only one level's worth sits on disk at a
   * time, but the bytes it took are not given back to the budget -- erring
   * towards stopping early.
   */
  private fun unpack(
      input: InputStream,
      target: File,
      depth: Int,
      prefix: String,
      /** The folders this archive's contents sit under, outermost first. */
      under: List<String>,
      tally: Tally,
      files: WritableArray,
  ) {
    ZipInputStream(input.buffered()).use { zip ->
      while (true) {
        if (tally.outOfSpace) return
        val entry = zip.nextEntry ?: break
        tally.index++

        if (entry.isDirectory) {
          zip.closeEntry()
          continue
        }

        val name = safeName(entry.name)
        val extension = name.substringAfterLast('.', "").lowercase()

        if (extension in archiveExtensions) {
          if (depth >= MAX_DEPTH) {
            // Deep enough. A zip can hold itself, so something has to say
            // when to stop, and anything this far down is far likelier to be
            // a loop than a filing scheme.
            tally.skipped++
            zip.closeEntry()
            continue
          }

          val inner = File(target, "inner-${tally.index}-$name")
          try {
            copyWithin(zip, inner, tally)
            val inside = sortName(prefix, entry.name) + "/"
            // An archive inside an archive is a folder like any other, and
            // whatever folders it sat in are above it.
            //
            // From the entry's own name, not from [name]: safeName has
            // already replaced everything outside A-Z0-9._- with an
            // underscore, which is right for a path on disk and wrong for a
            // folder anyone has to read -- an archive called 精灵老婆.zip
            // would have made a folder called ____.
            val innerRaw =
                entry.name.substringAfterLast('/').substringAfterLast('\\')
            val innerUnder =
                under +
                    directories(entry.name) +
                    listOfNotNull(
                        folderName(innerRaw.substringBeforeLast('.', innerRaw)),
                    )
            inner.inputStream().use {
              unpack(it, target, depth + 1, inside, innerUnder, tally, files)
            }
          } catch (e: Exception) {
            tally.failed++
          } finally {
            inner.delete()
          }
          zip.closeEntry()
          continue
        }

        if (extension !in mediaExtensions) {
          tally.skipped++
          zip.closeEntry()
          continue
        }

        // Our own path, built from our own directory and a counter, so two
        // entries called the same thing in different folders of the
        // archive cannot land on each other.
        val out = File(target, "${tally.index}-$name")
        try {
          copyWithin(zip, out, tally)
          if (out.length() == 0L) throw IOException("Empty entry")

          val file = Arguments.createMap()
          file.putString("path", out.absolutePath)
          file.putString("name", name)
          file.putString("sortName", sortName(prefix, entry.name))

          // Where it sat, as folder names. The import turns these into
          // folders of its own; nothing here writes them as directories.
          val where = Arguments.createArray()
          (under + directories(entry.name)).forEach { where.pushString(it) }
          file.putArray("folderPath", where)
          file.putString("mimeType", mimeFor(extension))
          file.putDouble("size", out.length().toDouble())
          files.pushMap(file)
        } catch (e: Exception) {
          // Encrypted, corrupt, or out of room. Leave nothing half
          // written: a partial file would be imported as a real one.
          out.delete()
          tally.failed++
        }
        zip.closeEntry()
      }
    }
  }

  /** The folders an entry's own name puts it in, its file name dropped. */
  private fun directories(entryName: String): List<String> =
      entryName
          .replace('\\', '/')
          .split('/')
          .dropLast(1)
          .mapNotNull { folderName(it) }

  /**
   * Pull the media out of one archive into a directory of our own choosing.
   *
   * Resolves { files, skipped, failed, outOfSpace }: what came out, how many
   * entries were not media, how many could not be read, and whether it
   * stopped for want of room rather than finishing. An archive that yields
   * nothing and failed on everything is the shape an encrypted one takes,
   * and the caller says so rather than claiming the zip was empty.
   */
  @ReactMethod
  fun extract(uriString: String, destDir: String, promise: Promise) {
    val resolver = reactApplicationContext.contentResolver
    val target = File(destDir)
    val tally = Tally()
    val files: WritableArray = Arguments.createArray()

    try {
      target.mkdirs()
      tally.budget = startingBudget(target)
      val input =
          resolver.openInputStream(Uri.parse(uriString))
              ?: throw IOException("Nothing to read at $uriString")

      val top = listOfNotNull(archiveName(Uri.parse(uriString)))
      input.use { unpack(it, target, 0, "", top, tally, files) }
    } catch (e: Exception) {
      promise.reject(ERR_FAILED, e.message, e)
      return
    }

    val result = Arguments.createMap()
    result.putArray("files", files)
    result.putInt("skipped", tally.skipped)
    result.putInt("failed", tally.failed)
    result.putBoolean("outOfSpace", tally.outOfSpace)
    promise.resolve(result)
  }

  /** Delete the directory an extraction wrote to, once it has been imported. */
  @ReactMethod
  fun clear(destDir: String, promise: Promise) {
    try {
      File(destDir).deleteRecursively()
      promise.resolve(true)
    } catch (e: Exception) {
      // Temporary files left behind are untidy, not broken.
      promise.resolve(false)
    }
  }

  companion object {
    const val NAME = "Zip"
    private const val ERR_FAILED = "failed"

    /**
     * How many archives deep to go: a zip of zips of zips of zips.
     *
     * Enough for any filing anyone does by hand, and short enough that a zip
     * which holds itself stops rather than running until the phone gives up.
     */
    private const val MAX_DEPTH = 4

    /** Disk space never spent on unpacking, so the phone stays usable. */
    private const val RESERVE_BYTES = 512L * 1024 * 1024
  }
}
