# Development environment and running on a real device

## 1. Environment confirmed on this machine (2026-12-15)

| Component | Version | Location / variable |
|---|---|---|
| Node.js | v24.15.0 | — |
| npm | 11.12.1 | — |
| JDK | 21.0.12 LTS | `JAVA_HOME=C:\Program Files\Java\jdk-21.0.12` |
| Android SDK | platforms 33–37 | `ANDROID_HOME=C:\Users\junha\AppData\Local\Android\Sdk` |
| build-tools | 34.0.0 / 35.0.0 / 36.0.0 / 36.1.0 / 37.0.0 | — |
| NDK | 28.2.13676358 | — |
| cmdline-tools | 22.0 | — |
| adb | 1.0.41 (37.0.0) | `$ANDROID_HOME\platform-tools\adb.exe` |
| Git | 2.54.0 | — |

Nothing is missing. `ANDROID_SDK_ROOT` is empty, but `ANDROID_HOME` is set and
Gradle finds the SDK through it.

## 2. How the project was created

```powershell
cd D:\junha\VideoPlayer
npx --yes @react-native-community/cli@latest init MediaPlayer --directory mobile --package-name com.junha.mediaplayer --skip-git-init
```

- Produces **React Native 0.89.0 + React 19.3.0 + TypeScript 6**. The template
  ships TypeScript, so no extra configuration is needed.
- **Bare RN (Community CLI) rather than Expo**: the project will bridge the VLC
  engine and call `MediaStore.createDeleteRequest()`, which needs an `android/`
  directory that stays editable. `expo-media-library` / `expo-image` can still
  be added later with `npx install-expo-modules@latest`, without changing the
  architecture.
- `--skip-git-init` keeps a nested repository out of `mobile/`. The repository
  belongs at `D:\junha\VideoPlayer`, alongside `desktop/` and `docs/`.

### Two corrections made after creation

1. **Package directory.** With `--package-name`, the CLI generated the wrong
   path `android/app/src/main/java/com/com.junha.mediaplayer/`. It was moved to
   `android/app/src/main/java/com/junha/mediaplayer/` (the `package
   com.junha.mediaplayer` declarations inside the files were already correct).
2. `name` in `package.json` changed from `com.junha.mediaplayer` to
   `mediaplayer`.

### Key versions (`android/build.gradle`)

```
minSdkVersion     24        # Android 7.0, broad enough
compileSdkVersion 37
targetSdkVersion  37
ndkVersion        28.2.13676358
kotlinVersion     2.3.21
```

> `targetSdk 37` means the strictest scoped-storage rules apply: deleting an
> original from the gallery **must** go through
> `MediaStore.createDeleteRequest()` and its system confirmation dialog. There
> is no silent delete. This matches the plan.

## 3. Getting it onto a device

### 3.1 On the phone: developer options and USB debugging

1. **Settings → About phone → Build number**, tap seven times until it says you
   are now a developer.
2. Back to **Settings → System → Developer options** (some vendors file it
   under "Other settings" or "Additional settings").
3. Turn on:
   - **USB debugging**
   - **Install via USB** (required on Xiaomi / Redmi / POCO, or installs fail)
   - **USB debugging (security settings)** (Xiaomi needs a signed-in Mi account)
4. Huawei / Honor: also lift the "allow ADB debugging in charge-only mode"
   restriction in developer options.
5. Connect with a **data cable**. Many charging cables carry no data; if nothing
   shows up, change the cable first.
6. Accept "Allow USB debugging?" on the phone, ticking **Always allow**.

### 3.2 On the computer: check adb sees the device

```powershell
adb devices -l
```

Expect something like:

```
List of devices attached
A1B2C3D4E5    device product:xxx model:xxx device:xxx
```

- Empty list → change the cable, change the USB port, or switch the phone's USB
  mode from "charge only" to "file transfer (MTP)".
- `unauthorized` → the prompt was never accepted, or was declined. Run
  `adb kill-server; adb start-server`, unplug and replug, authorise again.
- `offline` → `adb kill-server; adb start-server`, then replug.

### 3.3 Run it

```powershell
cd D:\junha\VideoPlayer\mobile
npm.cmd run android
```

This builds the debug APK, installs it over adb, starts the Metro bundler and
launches the app. The first build downloads Gradle and the dependencies and
takes a while; incremental builds afterwards finish in tens of seconds.

Metro has to stay running. To keep them apart, use one terminal for
`npm.cmd start` and another for `npm.cmd run android`.

### 3.4 Checklist

- [ ] The app starts on the device and shows the React Native welcome screen
- [ ] Shaking the phone (or `adb shell input keyevent 82`) opens the dev menu
- [ ] Editing text in `App.tsx` and saving updates the screen (Fast Refresh)
- [ ] **Reload** in the dev menu reloads by hand

## 4. Common problems

| Symptom | Cause and fix |
|---|---|
| `SDK location not found` | Create `android/local.properties` containing `sdk.dir=C\:\\Users\\junha\\AppData\\Local\\Android\\Sdk` |
| `INSTALL_FAILED_USER_RESTRICTED` | "Install via USB" is off on a Xiaomi-family device |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | An older build with the same package is installed. `adb uninstall com.junha.mediaplayer`, then install again |
| White screen / `Could not connect to development server` | Metro is not running, or the port is taken. `adb reverse tcp:8081 tcp:8081` |
| Port 8081 in use | `npm.cmd start -- --port 8088`, then `adb reverse tcp:8088 tcp:8088` |
| Edits do not refresh | Check Fast Refresh is on in the dev menu, or run `npm.cmd start -- --reset-cache` |
| Gradle build hangs or fails | `cd android; .\gradlew.bat clean`, then retry |

### Wireless debugging (optional, no cable)

Put the phone and the computer on the same Wi-Fi, connect once by cable, then:

```powershell
adb tcpip 5555
```

Find the IP under **Settings → About phone → Status**, unplug the cable and:

```powershell
adb connect 192.168.x.x:5555
```

## 5. Next

With MVP item 1 done (project created, running on a real device), item 2 is the
bottom tab bar and the routes for all ten screens: Library, NewFolder, Folder,
MoveTo, Picker, Importing, Player, Photo, Unlock, Settings.

---

## Appendix A: PowerShell will not run npm

Every ExecutionPolicy scope on this machine is `Undefined`, which means the
default `Restricted`, and npm fails with:

```
npm : File C:\Program Files\nodejs\npm.ps1 cannot be loaded because
running scripts is disabled on this system.
```

PowerShell resolves the `npm.ps1` shim first, and Restricted forbids every .ps1.
Node and the project itself are fine. **This project uses option A** and does
not change any system setting.

**A. (in use)** Call the `.cmd` directly, past the shim:

```powershell
npm.cmd run android
```

Same for `npx`, written as `npx.cmd`.

**B. (not used, kept for reference)** Relax the execution policy permanently:

```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

`RemoteSigned` lets locally written scripts run while requiring a valid
signature on downloaded ones. It applies to the current user only and needs no
administrator rights, which makes it a common setting on a Windows development
machine. The cost is that local .ps1 files may then execute. Option A develops
just as well, at four more characters per command.

## Appendix B: Honor 90 Lite, measured

Read with `adb` on 2026-12-15, **not** inferred from a spec sheet:

```
ro.product.model              CRT-NX1
ro.product.brand              HONOR
ro.build.version.release      15
ro.build.version.sdk          35
ro.build.version.incremental  9.0.0.208C636E11R2P3   (MagicOS 9)
```

MediaTek Dimensity 6020, LCD panel with no HDR certification.

### Developer options on MagicOS (not where stock Android puts them)

1. **Settings → About phone → Build number**, tap seven times
2. **Settings → System & updates → Developer options**
3. Turn on **USB debugging**
4. Turn on **Allow ADB debugging in charge-only mode** ← Honor / Huawei only
5. If installs fail, turn off **Monitor ADB installs**
6. Accept the prompt on the phone, ticking **Always allow**

MagicOS often resets the USB mode to charge-only. If adb cannot see the device,
set it back to **file transfer (MTP)**.

### What API 35 means for the plan (each one needs code)

| Item | Situation | Effect on the plan |
|---|---|---|
| Per-type media permissions | Android 13+ | Use `READ_MEDIA_IMAGES` / `READ_MEDIA_VIDEO` instead of `READ_EXTERNAL_STORAGE`. minSdk 24 means both sets are declared in the manifest and the request branches at runtime |
| **Partial gallery access** | Android 14+, **this device will hit it** | Adds `READ_MEDIA_VISUAL_USER_SELECTED`. The user can share only the items they pick, and the system may prompt again. The import flow has to treat "we only got part of the gallery" as a normal path, not an edge case |
| **Foreground services need a type** | Required on Android 14+, stricter on 15 | Importing large files needs a foreground service to survive backgrounding, which means declaring `android:foregroundServiceType="dataSync"` and requesting `FOREGROUND_SERVICE_DATA_SYNC`. Android 15 caps dataSync at six hours in total |
| **Edge-to-edge is mandatory** | Forced at targetSdk 35+ (this project is 37) | Content runs under the status and navigation bars. All ten screens, the bottom tab bar above all, must handle insets with `react-native-safe-area-context` or the gesture bar covers the controls. The template already ships that dependency |
| Deleting gallery originals | Android 11+ | Must use `MediaStore.createDeleteRequest()` and its system confirmation. No silent delete |
| AV1 hardware decode | Dimensity 6020 **has none** | Software decode only, and it stutters. A hardware limit, not a player bug |
| H.265 / HEVC hardware decode | Present | Fine |
| HDR | LCD, no HDR certification | HDR10 / HLG / Dolby Vision look washed out and flat |
| HEIC / AVIF | Android 9+ / 12+, both supported | — |

> Do not infer the chip's real codec list from a spec sheet. When format support
> is extended in stage 3, add a debug screen that enumerates the device's actual
> decoders with `MediaCodecList`, and trust that instead.

## MagicOS silences logcat (Honor 90 Lite)

Symptom: the app crashes on the device, but `adb logcat` shows **nothing** — no
`FATAL`, no `AndroidRuntime` stack, no `ReactNativeJS`, and the `-b crash` and
`-b events` buffers are empty too. It looks like the process dying without a
word.

The app is not at fault. Check the property:

```powershell
adb shell getprop persist.log.tag
```

MagicOS ships `S` (Silent): the global default log level is silent and only
explicitly allowed tags come through. To confirm, write a log from the shell and
read it back:

```powershell
adb shell log -p e -t PROBE "hello"; adb logcat -d -t 100 | Select-String PROBE
```

Nothing back means logging is silenced.

The consequence: **no stack at a crash does not mean the crash was not a Java
exception.** An uncaught `IllegalStateException` was once misread as a native
crash for exactly this reason.

Opening the logs back up for the current boot is worth a try:

```powershell
adb shell setprop log.tag D
```

**On this device it does not take** — the probe above still reads back nothing
after running it. `persist.log.tag` needs root to change permanently. Treat
logcat as unavailable here and use the two methods in the next section.

Even without logs, the vendor's own tags are not silenced, so the life and death
of the process is still visible:

```powershell
adb logcat -d | Select-String "MTK_APPList.*mediaplayer"
```

The moment of the crash is where `state:RESUMED` turns into `state:DEAD`.

## Debugging a crash without logcat

logcat is silenced on this device (see above), but two witnesses are still
talking.

### 1. Why the process died — `ApplicationExitInfo`

```powershell
adb shell dumpsys activity exit-info com.junha.mediaplayer
```

The `reason` field gives the cause outright. The useful distinction is:

| reason | Meaning | What it tells you |
|---|---|---|
| `4 (APP CRASH(EXCEPTION))` | Uncaught Java exception | A stack can be captured; look in the Java layer |
| `5 (APP CRASH(NATIVE))` | Native crash | A Java handler will not catch it; look for a tombstone |

A missing stack once led to the conclusion "this must be a native crash". This
interface disproved it directly. **Check this first, then decide which way to
look.**

### 2. The stack — `CrashLogger`

`MainApplication` installs an uncaught exception handler on debug builds that
writes to disk:

```powershell
adb shell run-as com.junha.mediaplayer cat files/crash.txt
```

Two things to know:

- **It must be installed after `loadReactNative()`.** RN installs its own
  handler on startup; installing before it means being replaced, and catching
  nothing at all.
- It swallows nothing. The previous handler still runs, so crash behaviour is
  unchanged.

The file is appended to and every entry is timestamped, so read the last one.
