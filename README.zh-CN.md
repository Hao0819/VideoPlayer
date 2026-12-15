# VideoPlayer

[English](README.md) · **简体中文**

一个用 React Native 开发的 Android 私人媒体播放器和相册。它会把你导入的内容
复制一份保存在应用自己的存储里,按文件夹整理,可以用手机的锁屏密码锁住某个
文件夹,播放视频时的手势操作接近现在的流媒体应用。

应用支持中英双语,在「设置」里切换语言。

> 仅支持 Android。开发和测试都在一台荣耀 90 Lite(Android 15)上进行,
> 没有在其他设备上运行过。

## 功能

**资料库**
- 文件夹:可设封面、重命名、删除,另有「未分类」
- 导入方式:相册选择器、其他应用的分享(照片、视频、zip),或从手机里选一个
  zip 文件
- 按文件名搜索;「最近添加」放在设置里
- 文件夹内容可以反向排序,也可以导出回相册
- 视频带时长角标

**私密文件夹**
- 把文件夹设为私密后,里面的内容不会出现在资料库和搜索里
- 解锁使用手机自己的锁屏验证(生物识别或 PIN/图案)

**视频**
- 全屏并自动旋转、倍速播放、可拖动的进度条
- 双指缩放和拖动画面;双击暂停
- 可选的「自动播放下一个」

**照片**
- 左右滑动切换,双指缩放
- **漫画模式**(按文件夹开启):在原有的左右滑动之外,还可以上下滑动翻页,
  或点击屏幕左右两侧翻页

**zip 导入**
- 在手机上用 `java.util.zip` 解压,不需要额外依赖;只导入图片和视频,其余跳过
- 压缩包里的文件名会被处理成安全的文件名,`../` 之类的路径无法写到目标目录之外

## 已知限制

- **AV1 无法播放**:没有 AV1 解码器的手机上不会播放,也没有软件解码兜底。
  这是有意的取舍,不是遗漏。
- **MPEG-TS 文件拖动进度条很慢**:这种格式没有索引,播放器只能扫描去找位置,
  任何设置都绕不开。同样的原因,它们也读不出时长。
- 带密码的 zip 无法读取。
- 没有字幕和音轨选择。
- release 包用的是 debug 签名(见下文),自己的设备上安装没问题,但不能上架
  应用商店。

做了什么、明确放弃了什么,以及一次因为会毁掉文件而被撤回的改动,都记录在
[`docs/remaining-work.md`](docs/remaining-work.md)。

## 技术栈

| | |
|---|---|
| 应用 | React Native 0.89、React 19、TypeScript、Hermes、新架构 |
| 导航 | React Navigation 7(原生 stack、底部 tab) |
| 存储 | SQLite(`@op-engineering/op-sqlite`),带版本化迁移 |
| 视频 | `react-native-video`(ExoPlayer / Media3) |
| 手势 | `react-native-gesture-handler` |
| 文件 | `@dr.pogodin/react-native-fs` |
| 原生代码 | Kotlin 模块:缩略图、zip、导出、生物识别、屏幕方向 |

Android:`minSdk 24`,`compileSdk`/`targetSdk 37`。

## 构建

需要 Node 22.11 或更高、JDK 21 和 Android SDK。先把真机准备好,见
[`docs/android-setup.md`](docs/android-setup.md)。

在 Windows PowerShell 里,如果脚本执行被限制,请用 `npm.cmd` 和 `npx.cmd`。

```powershell
cd mobile
npm.cmd install
```

### 在连接的手机上运行 debug 版

```powershell
cd android
.\gradlew installDebug
```

然后在另一个终端里启动 Metro,应用才能加载 JavaScript:

```powershell
cd mobile
npm.cmd start
```

### 打一个可以手动安装的 APK

```powershell
cd mobile\android
.\gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

`arm64-v8a` 是近几年所有手机用的架构,加上它还能让 APK 更小。在 Windows 上这个参数
也是必需的:release 版的原生构建会生成超过 260 个字符的文件路径,而编译器用的
`ninja` 工具不接受这样的路径。项目放在 `D:\junha\VideoPlayer` 这样的位置时,
32 位 ARM 的构建会因此失败。把项目挪到更短的路径并不可靠:出问题的那个文件名
本身就有 276 个字符,还没算它所在的目录,光缩短文件夹路径不够。

APK 会生成在:

```
mobile\android\app\build\outputs\apk\release\app-release.apk
```

release 包会把 JavaScript 打进 APK,所以不需要 Metro 也能运行。把它拷到手机上
点开安装,或者用 USB 安装:

```powershell
adb install -r mobile\android\app\build\outputs\apk\release\app-release.apk
```

**更新不会丢数据。** release 版和 debug 版用的是同一个应用 ID 和同一把签名密钥,
所以直接覆盖安装会保留资料库。卸载应用才会把数据删掉。

### 检查

```powershell
cd mobile
npx.cmd tsc --noEmit
npm.cmd run lint
```

## 项目结构

```
mobile/
  App.tsx                  入口;处理其他应用分享进来的内容
  src/
    screens/               每个页面一个文件
    components/            共用界面(网格、手势、可缩放视图)
    services/              导入、zip、资料库、缩略图、播放偏好
    db/                    SQLite 结构、迁移、查询
    navigation/            stack + tab、路由参数类型
    i18n/                  中英文字符串
  android/app/src/main/java/com/junha/mediaplayer/
                           Kotlin 原生模块
docs/                      环境说明、导航、剩余工作
```

## 许可证

[MIT](LICENSE)。
