# 手机版开发环境与真机运行

## 一、本机已确认的环境(2026-12-15)

| 组件 | 版本 | 位置 / 变量 |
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

环境齐全,无需补装。`ANDROID_SDK_ROOT` 为空,但 `ANDROID_HOME` 已设置,Gradle 能正常找到 SDK。

## 二、项目是怎么创建的

```powershell
cd D:\junha\VideoPlayer
npx --yes @react-native-community/cli@latest init MediaPlayer --directory mobile --package-name com.junha.mediaplayer --skip-git-init
```

- 生成 **React Native 0.89.0 + React 19.3.0 + TypeScript 6**,模板自带 TS,无需额外配置。
- 选**裸 RN(Community CLI)而不是 Expo**:后面要写 VLC 内核桥接和 `MediaStore.createDeleteRequest()`,需要一个长期可改的 `android/` 目录。日后若要用 `expo-media-library` / `expo-image`,可用 `npx install-expo-modules@latest` 接入,无需改架构。
- `--skip-git-init`:避免在 `mobile/` 里生成嵌套仓库。仓库应建在 `D:\junha\VideoPlayer` 根目录(`desktop/`、`docs/` 同级)。

### 创建后做的两处修正

1. **包目录结构**。CLI 带 `--package-name` 时会生成错误的目录
   `android/app/src/main/java/com/com.junha.mediaplayer/`。
   已改为正确的 `android/app/src/main/java/com/junha/mediaplayer/`
   (文件里的 `package com.junha.mediaplayer` 声明本来就是对的)。
2. `package.json` 的 `name` 由 `com.junha.mediaplayer` 改为 `mediaplayer`。

### 关键版本(`android/build.gradle`)

```
minSdkVersion     24        # Android 7.0,覆盖面够
compileSdkVersion 37
targetSdkVersion  37
ndkVersion        28.2.13676358
kotlinVersion     2.3.21
```

> `targetSdk 37` 意味着分区存储(Scoped Storage)规则最严:删除相册原件**必须**走
> `MediaStore.createDeleteRequest()` 弹系统确认框,无法静默删除。这与方案一致。

## 三、让真机跑起来

### 1. 手机侧:打开开发者选项和 USB 调试

1. **设置 → 关于手机 → 版本号**,连点 7 次,提示「您已处于开发者模式」。
2. 返回 **设置 → 系统 → 开发者选项**(部分机型在「其他设置」或「更多设置」下)。
3. 打开这三项:
   - **USB 调试**
   - **USB 安装**(小米 / Redmi / POCO 必开,否则装不上)
   - **USB 调试(安全设置)**(小米机型需登录小米账号才能开)
4. 华为 / 荣耀:开发者选项里还要关掉「仅充电模式下允许 ADB 调试」的限制。
5. 用**数据线**连电脑(很多充电线不带数据功能,连不上先换线)。
6. 手机弹出「允许 USB 调试吗?」→ 勾选「始终允许」→ **确定**。

### 2. 电脑侧:确认 adb 认到设备

```powershell
adb devices -l
```

期望看到类似:

```
List of devices attached
A1B2C3D4E5    device product:xxx model:xxx device:xxx
```

- 列表为空 → 换数据线 / 换 USB 口 / 手机上把 USB 模式从「仅充电」改成「传输文件 (MTP)」。
- 显示 `unauthorized` → 手机上没点「允许」,或点了「拒绝」。执行
  `adb kill-server; adb start-server`,拔插一次,重新授权。
- 显示 `offline` → `adb kill-server; adb start-server` 后重插。

### 3. 跑起来

```powershell
cd D:\junha\VideoPlayer\mobile
npm.cmd run android
```

这条命令会:编译 Debug APK → 通过 adb 安装到真机 → 启动 Metro 打包服务器 → App 自动打开。
首次编译要下载 Gradle 和依赖,耗时较久;之后增量编译在十几秒内。

Metro 需要一直开着。若想分开跑:一个终端 `npm.cmd start`,另一个 `npm.cmd run android`。

### 4. 验证清单

- [ ] App 在真机上启动,显示 React Native 欢迎页
- [ ] 摇一摇手机(或 `adb shell input keyevent 82`)能呼出开发者菜单
- [ ] 改 `App.tsx` 里的文字保存后,画面**自动刷新**(Fast Refresh)
- [ ] 开发者菜单里的 **Reload** 可手动重载

## 四、常见问题

| 现象 | 原因与处理 |
|---|---|
| `SDK location not found` | 新建 `android/local.properties`,写入 `sdk.dir=C\:\\Users\\junha\\AppData\\Local\\Android\\Sdk` |
| `INSTALL_FAILED_USER_RESTRICTED` | 小米系没开「USB 安装」 |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | 机上有同包名旧版。`adb uninstall com.junha.mediaplayer` 后重装 |
| App 白屏 / `Could not connect to development server` | Metro 没开,或端口被占。`adb reverse tcp:8081 tcp:8081` |
| 端口 8081 被占 | `npm.cmd start -- --port 8088`,并 `adb reverse tcp:8088 tcp:8088` |
| 改代码不刷新 | 开发者菜单确认 Fast Refresh 已开;或 `npm.cmd start -- --reset-cache` |
| Gradle 构建卡住 / 失败 | `cd android; .\gradlew.bat clean` 后重试 |

### 无线调试(可选,省数据线)

手机和电脑连同一个 Wi-Fi,先用数据线连一次,然后:

```powershell
adb tcpip 5555
```

在手机「设置 → 关于手机 → 状态信息」查到 IP,拔掉数据线后:

```powershell
adb connect 192.168.x.x:5555
```

## 五、下一步

MVP 第 1 项(建项目、跑通真机)完成后,进入第 2 项:
按设计稿搭底部标签栏和 10 个页面的路由(Library / NewFolder / Folder / MoveTo /
Picker / Importing / Player / Photo / Unlock / Settings)。

---

## 附一:PowerShell 跑不了 npm

本机 PowerShell 的 ExecutionPolicy 各作用域全是 `Undefined`,等于默认的
`Restricted`,会报:

```
npm : File C:\Program Files\nodejs\npm.ps1 cannot be loaded because
running scripts is disabled on this system.
```

原因是 PowerShell 优先解析 `npm.ps1` 这个 shim,而 Restricted 禁止一切 .ps1。
Node 和项目本身都没问题。**本项目采用 A 方案**,不改系统设置。

**A.(已采用)** 直接调 `.cmd`,绕开 shim:

```powershell
npm.cmd run android
```

`npx` 同理写成 `npx.cmd`。

**B.(未采用,存档备查)** 永久放开执行策略:

```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

`RemoteSigned` = 本地自己写的脚本可以跑,从网上下载的必须有有效签名。只作用于当前
用户,不需要管理员权限,是 Windows 上开发机的常见设置。代价是此后本地 .ps1 脚本
会被允许执行 —— 如果你不想放宽,用 A 方案一样能开发,只是每次要多打 4 个字符。

## 附二:Honor 90 Lite 实测信息

`adb` 实测(2026-12-15),**不是**凭规格表推断:

```
ro.product.model              CRT-NX1
ro.product.brand              HONOR
ro.build.version.release      15
ro.build.version.sdk          35
ro.build.version.incremental  9.0.0.208C636E11R2P3   (MagicOS 9)
```

芯片 MediaTek Dimensity 6020,LCD 屏无 HDR 认证。

### 开发者选项路径(MagicOS 与原生不同)

1. **设置 → 关于手机 → 版本号**,连点 7 次
2. **设置 → 系统和更新 → 开发人员选项**
3. 打开 **USB 调试**
4. 打开 **仅充电模式下允许 ADB 调试** ← Honor / Huawei 特有
5. 安装失败时关掉 **监控 ADB 安装应用**
6. 连线后手机弹窗 → 勾「始终允许」

MagicOS 常把 USB 模式重置回「仅充电」,连不上先改成**传输文件 (MTP)**。

### API 35 对方案的影响(四项,都要动代码)

| 项 | 情况 | 对方案的影响 |
|---|---|---|
| 细分媒体权限 | Android 13+ | 用 `READ_MEDIA_IMAGES` / `READ_MEDIA_VIDEO`,不再是 `READ_EXTERNAL_STORAGE`。minSdk 24 ⇒ 两套都要在 Manifest 声明,运行时按版本分支申请 |
| **部分相册授权** | Android 14+,**本机确定会遇到** | 多出 `READ_MEDIA_VISUAL_USER_SELECTED`。用户可以只授权选中的若干张,系统还会再次提示。导入流程必须把「只拿到部分相册」当正常路径处理,不是边缘情况 |
| **前台服务要声明类型** | Android 14+ 强制,15 更严 | 导入大文件时防后台被杀,要用前台服务,必须声明 `android:foregroundServiceType="dataSync"` 并申请 `FOREGROUND_SERVICE_DATA_SYNC`。Android 15 对 dataSync 类型有累计 6 小时上限 |
| **强制 edge-to-edge** | targetSdk 35+ 强制(本项目 37) | 内容会铺到状态栏和导航栏底下。10 个页面尤其底部标签栏必须用 `react-native-safe-area-context` 处理 inset,否则按钮被系统手势条压住。该依赖模板已自带 |
| 删除相册原件 | Android 11+ | 必须 `MediaStore.createDeleteRequest()` 弹系统确认框,无法静默删除 |
| AV1 硬解 | Dimensity 6020 **没有** | 只能软解,会卡。硬件限制,不是播放器 bug |
| H.265 / HEVC 硬解 | 有 | 正常 |
| HDR | LCD 无 HDR 认证 | HDR10 / HLG / 杜比视界画面发灰发平 |
| HEIC / AVIF | Android 9+ / 12+ ⇒ 均支持 | — |

> 芯片实际支持的编码列表不要凭规格表推断。阶段 3 做格式扩展时在 App 里加调试页,
> 用 `MediaCodecList` 枚举本机真实解码器,以那个结果为准。

## MagicOS 把 logcat 静音了(Honor 90 Lite)

症状:App 在真机上崩溃,但 `adb logcat` 里**什么都没有** —— 没有 `FATAL`、
没有 `AndroidRuntime` 栈、没有 `ReactNativeJS`,`-b crash` 和 `-b events`
两个缓冲区也是空的。看起来像「进程无声死亡」。

原因不在 App。查属性:

```powershell
adb shell getprop persist.log.tag
```

MagicOS 出厂值是 `S`(Silent),即全局默认日志等级为静默,只有被显式放行的
tag 才输出。验证方法 —— 从 shell 写一条日志再读回:

```powershell
adb shell log -p e -t PROBE "hello"; adb logcat -d -t 100 | Select-String PROBE
```

读不到就是被静音了。

这意味着:**崩溃时拿不到栈,不代表崩溃不是 Java 异常。** 曾经因此把一个
未捕获的 `IllegalStateException` 误判成原生崩溃。

放开当前这次开机的日志:

```powershell
adb shell setprop log.tag D
```

`persist.log.tag` 需要 root 才能永久改,所以**每次重启后要重设**。
设完再跑一次上面的 probe 确认生效。

即使没有日志,仍然可以定位:进程生死能从厂商自己的 tag 看出来,它们没被静音。

```powershell
adb logcat -d | Select-String "MTK_APPList.*mediaplayer"
```

`state:RESUMED` → `state:DEAD` 的时间点就是崩溃时刻。

## 拿不到 logcat 时怎么查崩溃

这台机器的 logcat 被静音(见上一节),但还有两个证人没被堵住。

### 1. 进程为什么死 —— `ApplicationExitInfo`

```powershell
adb shell dumpsys activity exit-info com.junha.mediaplayer
```

`reason` 字段直接给出死因,最有用的是区分这两种:

| reason | 含义 | 说明什么 |
|---|---|---|
| `4 (APP CRASH(EXCEPTION))` | Java 未捕获异常 | 栈能抓到,往 Java 层查 |
| `5 (APP CRASH(NATIVE))` | 原生崩溃 | Java 处理器抓不到,得看 tombstone |

曾经因为没有栈就断定「是原生崩溃」,这条接口直接否掉了那个判断。**先查它,再决定往哪个方向查。**

### 2. 栈 —— `CrashLogger`

`MainApplication` 在 debug 包里注册了落盘的未捕获异常处理器:

```powershell
adb shell run-as com.junha.mediaplayer cat files/crash.txt
```

两个坑:

- **必须装在 `loadReactNative()` 之后。** RN 启动时会注册自己的处理器,
  装在前面会被直接覆盖,一条都抓不到。
- 它不吞异常,写完仍交回上一个处理器,崩溃行为不变。

文件是追加的,每条带时间戳,看最后一条即可。
