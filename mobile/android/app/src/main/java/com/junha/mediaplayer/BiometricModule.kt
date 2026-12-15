package com.junha.mediaplayer

import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.util.concurrent.atomic.AtomicBoolean

/**
 * The lock on a private folder.
 *
 * Android's own prompt, so the fingerprint and face data never come near this
 * app -- it is told yes or no and nothing else. There is no passcode of our
 * own to store, and nothing of that kind to leak.
 *
 * What counts as proof is not one fixed thing. A side-mounted fingerprint
 * reader is often Class 2, which BIOMETRIC_STRONG rules out on its own, and
 * combining an authenticator with DEVICE_CREDENTIAL is only supported from
 * API 30. So rather than assert one combination and hide the feature when it
 * is refused, this asks for each in turn and uses the first the phone
 * accepts.
 *
 * It reports why when none is accepted, instead of a bare false. A feature
 * that silently is not there leaves nobody -- the user least of all -- any
 * way to find out what the phone actually said.
 */
class BiometricModule(context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  override fun getName(): String = NAME

  /**
   * Best first. The device credential rides along wherever it is allowed, so
   * a wet finger or an unenrolled sensor still leaves a way in; a lock with
   * no way in is a folder nobody can open.
   */
  private val candidates =
      listOf(
          Authenticators.BIOMETRIC_STRONG or Authenticators.DEVICE_CREDENTIAL,
          Authenticators.BIOMETRIC_WEAK or Authenticators.DEVICE_CREDENTIAL,
          Authenticators.DEVICE_CREDENTIAL,
          Authenticators.BIOMETRIC_STRONG,
          Authenticators.BIOMETRIC_WEAK,
      )

  /** The first combination this phone says it can actually use. */
  private fun resolve(manager: BiometricManager): Int? =
      candidates.firstOrNull {
        manager.canAuthenticate(it) == BiometricManager.BIOMETRIC_SUCCESS
      }

  private fun reasonFor(code: Int): String =
      when (code) {
        BiometricManager.BIOMETRIC_SUCCESS -> "ok"
        BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE -> "no_hardware"
        BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE -> "hw_unavailable"
        BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> "none_enrolled"
        BiometricManager.BIOMETRIC_ERROR_SECURITY_UPDATE_REQUIRED ->
            "update_required"
        BiometricManager.BIOMETRIC_ERROR_UNSUPPORTED -> "unsupported"
        BiometricManager.BIOMETRIC_STATUS_UNKNOWN -> "unknown"
        else -> "unknown"
      }

  /**
   * Resolves "ok" when the phone can ask, otherwise the reason it gave for
   * the best combination, which is the one worth reporting.
   */
  @ReactMethod
  fun status(promise: Promise) {
    val activity = reactApplicationContext.currentActivity
    if (activity == null) {
      promise.resolve("no_activity")
      return
    }

    try {
      val manager = BiometricManager.from(activity)
      if (resolve(manager) != null) {
        promise.resolve("ok")
        return
      }
      promise.resolve(reasonFor(manager.canAuthenticate(candidates[0])))
    } catch (e: Exception) {
      promise.resolve("unknown")
    }
  }

  /**
   * Ask. Resolves true only when the user proved who they are.
   *
   * A wrong finger does not settle this: onAuthenticationFailed leaves the
   * prompt open for another try, and a promise settles once, so answering
   * there would strand the prompt on screen with its answer already given.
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
      val settled = AtomicBoolean(false)

      try {
        val authenticators = resolve(BiometricManager.from(activity))
        if (authenticators == null) {
          promise.resolve(false)
          return@runOnUiThread
        }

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
                .setAllowedAuthenticators(authenticators)

        // Required when the device credential is not among them, and
        // rejected when it is. This follows the combination actually chosen,
        // not the API level, because which one that is varies by device.
        if (authenticators and Authenticators.DEVICE_CREDENTIAL == 0) {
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
