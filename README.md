# VideoPlayer

**English** · [简体中文](README.zh-CN.md)

A private media player and photo library for Android, built with React Native.
It keeps its own copy of what you import, organises it into folders, can lock
a folder behind the phone's screen lock, and plays video with gestures that
feel like a modern streaming app.

The app is bilingual (English and 简体中文); switch the language from
Settings.

> Android only. Developed and tested on a Honor 90 Lite (Android 15). It has
> not been run on other devices.

## Features

**Library**
- Folders with a cover picture, rename, delete, and an *Uncategorised* bucket
- Import from the gallery picker, from a share sheet (photos, videos, zips),
  or from a zip file picked off the phone
- Search by file name; a *Recently added* screen under Settings
- Reverse a folder's order; export a folder's contents back to the gallery
- Duration badges on videos

**Private folders**
- Mark a folder private; its contents leave the library and search
- Unlocking uses the phone's own screen lock (biometric or PIN/pattern)

**Video**
- Fullscreen with automatic rotation, playback speed, and a draggable
  progress bar
- Pinch to zoom and pan; double-tap to pause
- Optional autoplay of the next video

**Photos**
- Swipe between photos, pinch to zoom
- **Comic mode** (per folder): page by swiping up/down or tapping the left and
  right edges, on top of ordinary horizontal swiping

**Zip import**
- Unpacks on the device with `java.util.zip` (no extra dependency); only
  pictures and videos are imported, the rest is skipped
- Entry names are reduced to a safe file name, so `../` paths cannot write
  outside the destination

## Known limitations

- **AV1 will not play** on phones without an AV1 decoder, and there is no
  software fallback. This is a decision, not a gap.
- **MPEG-TS files seek slowly.** The format carries no index, so a player has
  to scan for a position, and no setting avoids that. They also show no
  duration, for the same reason.
- Password-protected zips cannot be read.
- Subtitle and audio-track selection are not implemented.
- The release build is signed with the debug keystore (see below), so it is
  fine for your own devices but not for the Play Store.

See [`docs/remaining-work.md`](docs/remaining-work.md) for what was built, what
was ruled out, and one change that was tried and reverted because it
destroyed files.

## Tech stack

| | |
|---|---|
| App | React Native 0.89, React 19, TypeScript, Hermes, New Architecture |
| Navigation | React Navigation 7 (native stack, bottom tabs) |
| Storage | SQLite via `@op-engineering/op-sqlite`, with versioned migrations |
| Video | `react-native-video` (ExoPlayer / Media3) |
| Gestures | `react-native-gesture-handler` |
| Files | `@dr.pogodin/react-native-fs` |
| Native code | Kotlin modules for thumbnails, zip, export, biometrics and orientation |

Android: `minSdk 24`, `compileSdk`/`targetSdk 37`.

## Building

You need Node 22.11 or later, JDK 21, and the Android SDK. Set up a device
first: see [`docs/android-setup.md`](docs/android-setup.md).

On Windows PowerShell, use `npm.cmd` and `npx.cmd` if script execution is
restricted.

```powershell
cd mobile
npm.cmd install
```

### Run a debug build on a connected phone

```powershell
cd android
.\gradlew installDebug
```

Then, in a second terminal, start Metro so the app can load its JavaScript:

```powershell
cd mobile
npm.cmd start
```

### Build an APK to install by hand

```powershell
cd mobile\android
.\gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

`arm64-v8a` is what every phone made in the last several years runs, and it
makes the APK smaller. It is also needed on Windows: the native build of the
release variant creates file paths longer than the 260 characters the
compiler's `ninja` tool accepts, and the 32-bit ARM build fails on that when
the project sits at a path like `D:\junha\VideoPlayer`. Moving the project to a
shorter path is not a reliable fix: the offending file name is already 276
characters before the directory it sits in, so it takes more than a short
folder to get under the limit.

The APK is written to:

```
mobile\android\app\build\outputs\apk\release\app-release.apk
```

A release build bundles the JavaScript into the APK, so it runs without Metro.
Copy it to the phone and open it, or install it over USB:

```powershell
adb install -r mobile\android\app\build\outputs\apk\release\app-release.apk
```

**Your data survives an update.** The release build uses the same application
id and the same signing key as the debug build, so installing it over a debug
install keeps the library. Uninstalling the app deletes it.

### Checks

```powershell
cd mobile
npx.cmd tsc --noEmit
npm.cmd run lint
```

## Project layout

```
mobile/
  App.tsx                  entry; handles intents shared into the app
  src/
    screens/               one file per screen
    components/            shared UI (grids, gestures, zoomable views)
    services/              import, zip, library, thumbnails, playback prefs
    db/                    SQLite schema, migrations, queries
    navigation/            stack + tabs, route types
    i18n/                  English and Chinese strings
  android/app/src/main/java/com/junha/mediaplayer/
                           Kotlin native modules
docs/                      setup notes, navigation, remaining work
```

## License

[MIT](LICENSE).
