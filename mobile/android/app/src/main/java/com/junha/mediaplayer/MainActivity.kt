package com.junha.mediaplayer

import android.content.Intent
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "MediaPlayer"

  /**
   * Returns the instance of the [ReactActivityDelegate].
   *
   * The delegate is subclassed only to answer getLaunchOptions, which is how a
   * share that started the app reaches JS: whatever it returns becomes the root
   * component's initial props. It is read once, during onCreate, so a later
   * share cannot arrive this way.
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      object : DefaultReactActivityDelegate(this, mainComponentName) {
        override fun getLaunchOptions(): Bundle? =
            SharedMedia.launchOptions(this@MainActivity, intent)
      }

  /**
   * A share that arrives while the app is already running.
   *
   * With launchMode="singleTask" Android reuses this activity instead of
   * starting another, so without this the second and every later share would
   * do nothing at all. setIntent keeps getIntent() in step, since the original
   * launch intent would otherwise stay the current one forever.
   */
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    SharedMedia.emit(this, intent)
  }
}
