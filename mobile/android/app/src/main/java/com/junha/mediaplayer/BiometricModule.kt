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

  private fun works(manager: BiometricManager, authenticators: Int): Boolean =
      manager.canAuthenticate(authenticators) == BiometricManager.BIOMETRIC_SUCCESS

  /**
   * What to actually ask for on this phone.
   *
   * Asking for a biometric paired with the device credential looks like the
   * obvious thing, and canAuthenticate agrees to it even when no finger is
   * enrolled, because the credential alone satisfies the pair. The prompt
   * then builds its fingerprint dialog, finds nothing to read, and takes it
   * away again -- a half-second flash of a dialog before the PIN screen the
   * user was always going to get.
   *
   * So the enrolment is settled first. A biometric that is really there gets
   * paired with the credential, to leave a way in for a wet finger. Where
   * none is enrolled, the credential is asked for on its own and no dialog
   * is built.
   */
  private fun resolve(manager: BiometricManager): Int? {
    val credential =
        if (works(manager, Authenticators.DEVICE_CREDENTIAL)) {
          Authenticators.DEVICE_CREDENTIAL
        } else {
          0
        }

    for (biometric in
        listOf(Authenticators.BIOMETRIC_STRONG, Authenticators.BIOMETRIC_WEAK)) {
      if (!works(manager, biometric)) continue

      // Pairing is only supported from API 30, and a phone may still refuse
      // a pair it is asked about, so the pair is checked rather than assumed.
      val paired = biometric or credential
      if (credential != 0 && works(manager, paired)) return paired
      return biometric
    }

    return if (credential != 0) credential else null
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
      promise.resolve(
          reasonFor(
              manager.canAuthenticate(
                  Authenticators.BIOMETRIC_STRONG or Authenticators.DEVICE_CREDENTIAL
              )
          )
      )
    } catch (e: Exception) {
      promise.resolve("unknown")
    }
  }

  /**
   * Ask. Resolves "ok", or "err:N" carrying the code Android gave.
   *
   * It used to answer a bare boolean, which made every way of not getting in
   * the same thing. They are not: backing out is the user's decision, being
   * locked out after too many tries is worth saying, and ERROR_CANCELED is
   * the system taking the prompt away because the app stopped -- which is
   * what happens while the device-credential screen is up, and is no verdict
   * on the user at all.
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
      promise.resolve("err:0")
      return
    }

    activity.runOnUiThread {
      val settled = AtomicBoolean(false)

      try {
        val authenticators = resolve(BiometricManager.from(activity))
        if (authenticators == null) {
          promise.resolve("err:0")
          return@runOnUiThread
        }

        val callback =
            object : BiometricPrompt.AuthenticationCallback() {
              override fun onAuthenticationSucceeded(
                  result: BiometricPrompt.AuthenticationResult
              ) {
                if (settled.compareAndSet(false, true)) promise.resolve("ok")
              }

              override fun onAuthenticationError(code: Int, message: CharSequence) {
                if (settled.compareAndSet(false, true)) {
                  promise.resolve("err:$code")
                }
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
        if (settled.compareAndSet(false, true)) promise.resolve("err:0")
      }
    }
  }

  companion object {
    const val NAME = "Biometric"
  }
}
