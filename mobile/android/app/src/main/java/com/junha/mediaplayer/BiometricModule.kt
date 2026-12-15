package com.junha.mediaplayer

import android.os.Build
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * The lock on a private folder.
 *
 * Android's own prompt, through androidx.biometric, so the fingerprint and
 * face data never come near this app -- it is told yes or no and nothing
 * else. There is no passcode of our own to store, and nothing to leak.
 *
 * The device's PIN or pattern is allowed as well as a fingerprint. A lock
 * with no way in for someone who has not enrolled a fingerprint, or whose
 * sensor is wet, is a folder nobody can open.
 */
class BiometricModule(context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  override fun getName(): String = NAME

  /**
   * Which authenticators this device will take.
   *
   * BIOMETRIC_STRONG combined with DEVICE_CREDENTIAL is only supported from
   * API 30. Below that the combination throws, so those versions get the
   * biometric on its own with a cancel button of our own wording.
   */
  private fun allowed(): Int =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        BiometricManager.Authenticators.BIOMETRIC_STRONG or
            BiometricManager.Authenticators.DEVICE_CREDENTIAL
      } else {
        BiometricManager.Authenticators.BIOMETRIC_WEAK
      }

  /** Whether this phone can ask at all: a sensor, and something enrolled. */
  @ReactMethod
  fun isAvailable(promise: Promise) {
    val activity = reactApplicationContext.currentActivity
    if (activity == null) {
      promise.resolve(false)
      return
    }
    val status = BiometricManager.from(activity).canAuthenticate(allowed())
    promise.resolve(status == BiometricManager.BIOMETRIC_SUCCESS)
  }

  /**
   * Ask. Resolves true when the user proved who they are, false when they
   * backed out or the prompt gave up.
   *
   * A wrong finger does not settle this: onAuthenticationFailed leaves the
   * prompt open for another try, and a promise can only be settled once, so
   * settling there would strand the prompt on screen with its answer already
   * delivered.
   */
  @ReactMethod
  fun authenticate(
      title: String,
      subtitle: String,
      cancelLabel: String,
      promise: Promise,
  ) {
    val activity = reactApplicationContext.currentActivity as? FragmentActivity
    if (activity == null) {
      promise.resolve(false)
      return
    }

    activity.runOnUiThread {
      val settled = java.util.concurrent.atomic.AtomicBoolean(false)
      val callback =
          object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(
                result: BiometricPrompt.AuthenticationResult
            ) {
              if (settled.compareAndSet(false, true)) promise.resolve(true)
            }

            override fun onAuthenticationError(code: Int, message: CharSequence) {
              // Cancelled, backed out, or locked out after too many tries.
              // All of them mean the same thing here: not opened.
              if (settled.compareAndSet(false, true)) promise.resolve(false)
            }
          }

      try {
        val prompt =
            BiometricPrompt(
                activity,
                ContextCompat.getMainExecutor(activity),
                callback,
            )

        val builder =
            BiometricPrompt.PromptInfo.Builder()
                .setTitle(title)
                .setSubtitle(subtitle)
                .setAllowedAuthenticators(allowed())

        // A negative button is required without DEVICE_CREDENTIAL and
        // rejected with it, so it goes on exactly the branch that lacks one.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
          builder.setNegativeButtonText(cancelLabel)
        }

        prompt.authenticate(builder.build())
      } catch (e: Exception) {
        if (settled.compareAndSet(false, true)) promise.resolve(false)
      }
    }
  }

  companion object {
    const val NAME = "Biometric"
  }
}
