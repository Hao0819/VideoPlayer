package com.junha.mediaplayer

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // Packages that cannot be autolinked yet can be added manually here, for example:
          // add(MyReactNativePackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()

    loadReactNative(this)

    // 必须放在 loadReactNative 之后:RN 启动时会注册自己的未捕获异常处理器,
    // 放在前面会被它直接覆盖掉(第一版就是这么漏掉崩溃栈的)。
    // 放在后面,我们包住 RN 的那个,再把异常原样交回去。
    //
    // 测试机的 logcat 被 MagicOS 静音,崩溃栈只能靠这个落盘。见 CrashLogger。
    if (BuildConfig.DEBUG) {
      CrashLogger.install(this)
    }
  }
}
