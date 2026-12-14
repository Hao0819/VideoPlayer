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
 * 把未捕获异常写进应用私有目录。
 *
 * 为什么需要它:测试机(Honor 90 Lite / MagicOS)把 logcat 全局静音了
 * —— persist.log.tag=S,而且 `adb shell setprop log.tag D` 也改不动。
 * 结果是 AndroidRuntime 的 FATAL 栈根本读不到,崩溃看起来像「进程无声死亡」。
 *
 * 调试包可以直接读出来,不需要 root:
 *   adb shell run-as com.junha.mediaplayer cat files/crash.txt
 *
 * 只在 debug 包里安装。它不吞异常 —— 写完之后仍然交给原来的处理器,
 * 崩溃行为和原先完全一致。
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

      // 不改变崩溃行为:原样交回去
      previous?.uncaughtException(thread, throwable)
    }
  }
}
