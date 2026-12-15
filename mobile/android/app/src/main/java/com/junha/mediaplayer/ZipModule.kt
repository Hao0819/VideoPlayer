package com.junha.mediaplayer

import android.net.Uri
import android.webkit.MimeTypeMap
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableArray
import java.io.File
import java.io.FileOutputStream
import java.util.zip.ZipInputStream

/**
 * Unpacks a zip so the pictures and videos inside it can be imported.
 *
 * java.util.zip is part of Android, so this needs no dependency. What it
 * cannot do is read an encrypted archive, and it says so rather than
 * stopping half way.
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

  private fun mimeFor(extension: String): String =
      MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension)
          ?: if (extension in setOf("mp4", "mov", "mkv", "webm", "3gp", "avi")) {
            "video/mp4"
          } else {
            "image/jpeg"
          }

  /**
   * Pull the media out of one archive into a directory of our own choosing.
   *
   * Resolves { files, skipped, failed }: what came out, how many entries were
   * not media, and how many could not be read. An archive that yields nothing
   * and failed on everything is the shape an encrypted one takes, and the
   * caller says so rather than claiming the zip was empty.
   */
  @ReactMethod
  fun extract(uriString: String, destDir: String, promise: Promise) {
    val resolver = reactApplicationContext.contentResolver
    val target = File(destDir)

    var skipped = 0
    var failed = 0
    val files: WritableArray = Arguments.createArray()

    try {
      target.mkdirs()
      val input =
          resolver.openInputStream(Uri.parse(uriString))
              ?: throw java.io.IOException("Nothing to read at $uriString")

      ZipInputStream(input.buffered()).use { zip ->
        var index = 0
        while (true) {
          val entry = zip.nextEntry ?: break
          index++

          if (entry.isDirectory) {
            zip.closeEntry()
            continue
          }

          val name = safeName(entry.name)
          val extension = name.substringAfterLast('.', "").lowercase()
          if (extension !in mediaExtensions) {
            skipped++
            zip.closeEntry()
            continue
          }

          // Our own path, built from our own directory and a counter, so two
          // entries called the same thing in different folders of the
          // archive cannot land on each other.
          val out = File(target, "$index-$name")
          try {
            FileOutputStream(out).use { sink -> zip.copyTo(sink) }
            if (out.length() == 0L) throw java.io.IOException("Empty entry")

            val file = Arguments.createMap()
            file.putString("path", out.absolutePath)
            file.putString("name", name)
            file.putString("mimeType", mimeFor(extension))
            file.putDouble("size", out.length().toDouble())
            files.pushMap(file)
          } catch (e: Exception) {
            // Encrypted, corrupt, or out of room. Leave nothing half
            // written: a partial file would be imported as a real one.
            out.delete()
            failed++
          }
          zip.closeEntry()
        }
      }
    } catch (e: Exception) {
      promise.reject(ERR_FAILED, e.message, e)
      return
    }

    val result = Arguments.createMap()
    result.putArray("files", files)
    result.putInt("skipped", skipped)
    result.putInt("failed", failed)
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
  }
}
