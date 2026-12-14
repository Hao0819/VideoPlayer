package com.junha.mediaplayer

import android.content.Context
import android.util.Log
import java.io.File
import java.io.FileWriter
import java.io.PrintWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Write uncaught exceptions to the app's private storage.
 *
 * Why this exists: the test device (Honor 90 Lite / MagicOS) silences logcat
 * globally with persist.log.tag=S, and `adb shell setprop log.tag D` does not
 * take either. The AndroidRuntime FATAL stack never reaches the host, so a
 * crash looks like the process dying without a word.
 *
 * On a debug build it reads back without root:
 *   adb shell run-as com.junha.mediaplayer cat files/crash.txt
 *
 * Installed on debug builds only. It swallows nothing: the previous handler
 * still runs afterwards, so crash behaviour is exactly as it was.
 */
object CrashLogger {

  private const val TAG = "CrashLogger"
  private const val FILE_NAME = "crash.txt"

  fun install(context: Context) {
    val previous = Thread.getDefaultUncaughtExceptionHandler()

    Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
      try {
        val stamp = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(Date())
        val file = File(context.filesDir, FILE_NAME)

        PrintWriter(FileWriter(file, true)).use { writer ->
          writer.println("================================================")
          writer.println("time   : $stamp")
          writer.println("thread : ${thread.name}")
          writer.println("------------------------------------------------")
          throwable.printStackTrace(writer)
          writer.println()
        }
      } catch (t: Throwable) {
        Log.e(TAG, "Failed to record crash", t)
      }

      // Leave crash behaviour alone: hand it straight back
      previous?.uncaughtException(thread, throwable)
    }
  }
}
