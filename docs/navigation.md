# 手机版路由结构

对应设计稿 10 屏:https://claude.ai/artifact/1tueAs9ahpMmcw2PnvydAV

## 树形

```
GestureHandlerRootView
└─ SafeAreaProvider
   └─ NavigationContainer (深色主题,取自 src/theme.ts)
      └─ RootStack (native-stack)
         ├─ Tabs ─────────────────── BottomTabs
         │    ├─ Library   1 资源库
         │    ├─ Picker    5 从相册选择
         │    └─ Settings  10 设置
         │
         ├─ 压栈整屏(带返回头)
         │    ├─ Folder    3 文件夹内容(多选)
         │    ├─ Unlock    9 私密文件夹验证
         │    └─ Importing 6 导入搬运中
         │
         ├─ 底部弹层(formSheet)
         │    ├─ NewFolder 2 新建文件夹
         │    └─ MoveTo    4 移动到文件夹
         │
         └─ 沉浸式全屏(自带控件,隐藏状态栏)
              ├─ Player    7 视频播放
              └─ Photo     8 照片查看
```

## 路由参数

参数按数据模型(Folder / Asset)定,后面接真实数据不用改签名。
定义在 `src/navigation/types.ts`。

| 路由 | 参数 |
|---|---|
| `Folder` | `{ folderId: string; name: string }` |
| `Unlock` | `{ folderId: string; name: string }` |
| `Player` | `{ assetId: string; title?: string }` |
| `Photo` | `{ assetId: string; folderId?: string }` |
| `Importing` | `{ assetIds: string[]; targetFolderId: string \| null; deleteOriginals: boolean }` |
| `MoveTo` | `{ assetIds: string[] }` |
| `NewFolder` | 无 |

`types.ts` 里用 `declare global` 扩展了 `ReactNavigation.RootParamList`,
所以 `useNavigation()` 不传泛型也有类型提示。

## 两条值得记住的约定

**Unlock 验证通过用 `replace` 而不是 `navigate`。** 否则用户从私密文件夹返回时会退回
验证屏,再按一次又回到文件夹,出不去。

**移动文件夹只改 `Asset.folderId`,不搬动真实文件。** 文件夹是 App 内的逻辑分类,
真实文件一直待在私有目录原地。

## edge-to-edge 的处理方式

Android 15 + targetSdk 37 强制 edge-to-edge,内容会铺到状态栏和手势条下面。
三类页面处理方式不同:

| 页面 | 怎么处理 |
|---|---|
| 标签栏内三屏 | **底部**交给 bottom-tabs 自己算,不要给 `tabBarStyle` 设 `height`,一设就会被手势条压住。**顶部**要在 `TabNavigator` 的 `sceneStyle` 里加 `paddingTop: insets.top`,否则标题会钻到状态栏下面(实测踩过) |
| 压栈整屏 / 弹层 | `ScreenScaffold` 的 `bottomInset` 开关,用 `useSafeAreaInsets()` 加到 `paddingBottom` |
| Player / Photo | 画面铺满,顶部控件加 `insets.top`、底部控件加 `insets.bottom`,状态栏 `hidden` |

另外 RN 0.89 的 `StatusBar` 已经**移除** `backgroundColor` 和 `translucent` 两个
prop —— 因为 Android 上 edge-to-edge 永远开启,没有给状态栏单独上色这回事了。
只剩 `barStyle` / `hidden` / `animated` / `showHideTransition`。

## 骨架阶段的占位

`src/components/ScreenScaffold.tsx` 是统一的占位屏:显示屏号、职责、收到的路由参数、
待实现清单,以及可跳转的按钮。做真实页面时逐个替换掉,`theme.ts` 和路由类型保持不动。

标签栏图标在 `src/components/TabIcon.tsx`,用 `View` 画的,没引图标库也没用 emoji。
以后要换成 `react-native-svg` 的话只改这一个文件。

## 界面语言与系统返回键

**界面支持英文和中文切换**,在「设置」页。首次启动跟随系统语言,之后记住用户的选择
(AsyncStorage,key `settings.language`)。代码注释保留中文。

文案放在 `src/i18n/strings.ts`,扁平的点号 key。英文是基准,中文表声明为
`Record<keyof typeof en, string | readonly string[]>` —— **漏翻一条 `tsc` 就报 TS2741**,
不会出现半中半英的界面。取值用 `t()`(字符串)和 `tl()`(列表),两者在类型上互不串台;
`t()` 支持 `{name}` 占位符。

`I18nProvider` 在读回存储值之前渲染 `null`,避免界面先闪一下错误语言再跳回来。
语言选项名(English / 中文)各用各自的语言写、不跟着当前语言翻译,否则看不懂当前
语言的人找不到自己那一项。

**系统返回键必须在 Manifest 里关掉预测性返回**,否则在 Android 13–15 上完全失效:

```xml
<application android:enableOnBackInvokedCallback="false" ...>
```

原因是 RN 0.89 的 `ReactActivity` 只在这个条件成立时才注册返回回调:

```kotlin
// react-native/ReactAndroid/.../util/AndroidVersion.kt
fun isAtLeastTargetSdk36(context: Context): Boolean =
    Build.VERSION.SDK_INT >= 36 && targetSdkVersion >= 36
```

注意是 `Build.VERSION.SDK_INT >= 36`,要求**设备**跑 Android 16。而 Android 15
(SDK_INT 35)对 targetSdk ≥ 35 的应用**已经**默认开启预测性返回、不再调
`onBackPressed()`。于是在 Android 13–15 上:系统不走老路径,RN 的新回调又没注册,
返回键两头落空。

关掉这个开关就回到 `onBackPressed()` 老路径,RN 能正常转给 `BackHandler` 和
React Navigation。设备升到 Android 16 后系统会强制预测性返回、忽略此开关,但那时
RN 自己的回调会注册,所以这一行可以一直留着,两种情况都覆盖。

改的是 Manifest,**必须重新构建**,Fast Refresh 不生效。
