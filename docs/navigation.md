# Navigation structure

Matches the ten screens in the design: https://claude.ai/artifact/1tueAs9ahpMmcw2PnvydAV

## Tree

```
GestureHandlerRootView
└─ SafeAreaProvider
   └─ NavigationContainer (dark theme, from src/theme.ts)
      └─ RootStack (native-stack)
         ├─ Tabs ─────────────────── BottomTabs
         │    ├─ Library   1 Library
         │    ├─ Picker    5 Pick from gallery
         │    └─ Settings  10 Settings
         │
         ├─ Pushed screens with a back header
         │    ├─ Folder    3 Folder contents, multi-select
         │    ├─ Unlock    9 Private folder unlock
         │    └─ Importing 6 Import in progress
         │
         ├─ Bottom sheets (formSheet)
         │    ├─ NewFolder 2 New folder
         │    └─ MoveTo    4 Move to folder
         │
         └─ Immersive full screen (own controls, status bar hidden)
              ├─ Player    7 Video playback
              └─ Photo     8 Photo viewer
```

## Route params

Params follow the data model (Folder / Asset), so wiring real data in later
will not change these signatures. Defined in `src/navigation/types.ts`.

| Route | Params |
|---|---|
| `Folder` | `{ folderId: string; name: string }` |
| `Unlock` | `{ folderId: string; name: string }` |
| `Player` | `{ assetId: string; title?: string }` |
| `Photo` | `{ assetId: string; folderId?: string }` |
| `Importing` | `{ assetIds: string[]; targetFolderId: string \| null; deleteOriginals: boolean }` |
| `MoveTo` | `{ assetIds: string[] }` |
| `NewFolder` | none |

`types.ts` widens `ReactNavigation.RootParamList` through `declare global`, so
`useNavigation()` is typed without passing a generic.

## Two conventions worth remembering

**A successful unlock uses `replace`, not `navigate`.** Otherwise going back
from a private folder returns to the unlock screen, which sends the user
forward into the folder again, with no way out.

**Moving between folders only changes `Asset.folderId`; no file is moved.**
Folders are a logical grouping inside the app, and the real files stay where
they are in private storage.

## How edge-to-edge is handled

Android 15 with targetSdk 37 forces edge-to-edge, so content runs under the
status bar and the gesture bar. The three kinds of screen differ:

| Screen | Handling |
|---|---|
| The three inside the tab bar | **Bottom**: leave it to bottom-tabs, and do not set `height` on `tabBarStyle` — doing so puts the bar under the gesture bar. **Top**: add `paddingTop: insets.top` to `sceneStyle` in `TabNavigator`, or titles slide under the status bar (seen on the device) |
| Pushed screens and sheets | The `bottomInset` flag on `ScreenScaffold`, which adds `useSafeAreaInsets()` to `paddingBottom` |
| Player / Photo | The picture fills the screen; top controls add `insets.top`, bottom controls add `insets.bottom`, and the status bar is `hidden` |

RN 0.89 has also **removed** the `backgroundColor` and `translucent` props from
`StatusBar`: edge-to-edge is always on under Android, so colouring the status
bar separately no longer exists. What remains is `barStyle`, `hidden`,
`animated` and `showHideTransition`.

## Screens, real and scaffolded

Real screens so far: **Library** and **Picker**.

`src/components/ThumbnailGrid.tsx` is the shared virtualised grid, a FlatList
at three columns that takes page content through `ListHeaderComponent`. Picker
uses it and Folder will. Do not go back to laying a page out with `map`: a
gallery runs to thousands of items and mounting them all freezes the app.

`src/components/ScreenScaffold.tsx` is the placeholder for everything else. It
shows the screen number, what the screen is for, the route params it received,
a list of what is still to build, and buttons to the screens it leads to. They
get replaced one at a time, while `theme.ts` and the route types stay as they
are.

Tab bar icons live in `src/components/TabIcon.tsx`, drawn from plain `View`s —
no icon library, no emoji. Moving to `react-native-svg` later touches only that
file.

## Interface language

**The interface switches between English and Mandarin** from the Settings
screen. It follows the system language on first launch and remembers the choice
afterwards (AsyncStorage, key `settings.language`).

Strings live in `src/i18n/strings.ts` under flat dotted keys. English is the
source of truth, and the Chinese table is declared as
`Record<keyof typeof en, string | readonly string[]>` — **a missing entry makes
`tsc` fail with TS2741**, so a half-translated screen cannot ship. Values are
read with `t()` for strings and `tl()` for lists, which the types keep apart;
`t()` fills `{name}` placeholders.

`I18nProvider` renders `null` until the stored value has been read, so the UI
does not flash the wrong language first. The names in the language switch
(English / 中文) are each written in their own language and are never
translated, or someone who cannot read the current language could not find
their own.

## The system back button

**Predictive back has to be turned off in the manifest**, or the back button
does nothing at all on Android 13–15:

```xml
<application android:enableOnBackInvokedCallback="false" ...>
```

RN 0.89's `ReactActivity` only registers its back callback when this holds:

```kotlin
// react-native/ReactAndroid/.../util/AndroidVersion.kt
fun isAtLeastTargetSdk36(context: Context): Boolean =
    Build.VERSION.SDK_INT >= 36 && targetSdkVersion >= 36
```

Note `Build.VERSION.SDK_INT >= 36`: it requires the **device** to run Android
16. Meanwhile Android 15 (SDK_INT 35) **already** enables predictive back by
default for apps at targetSdk 35 or above, and stops calling `onBackPressed()`.
So on Android 13–15 the system skips the old path and RN never registers the
new callback. The button falls between the two.

Turning the flag off returns to the `onBackPressed()` path, which RN forwards
to `BackHandler` and React Navigation as usual. Once a device runs Android 16
the system forces predictive back and ignores the flag, but by then RN
registers its own callback, so the line covers both cases and can stay.

This is a manifest change, so it **needs a rebuild**; Fast Refresh will not
pick it up.
