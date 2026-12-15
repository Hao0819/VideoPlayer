/**
 * UI strings. English is the source of truth; the Chinese table is typed as
 * Record<Key, ...> so that a missing entry fails tsc rather than shipping a
 * screen that is half translated.
 *
 * A value is either a string or an array of strings, the latter for lists
 * such as the to-do blocks. They are read with t() and tl(), which the types
 * keep apart.
 */

export const LANGUAGES = ['en', 'zh'] as const;
export type Lang = (typeof LANGUAGES)[number];

/** Names shown in the language switch: always in their own language, never translated */
export const LANGUAGE_LABELS: Record<Lang, string> = {
  en: 'English',
  zh: '中文',
};

const en = {
  // Common
  'common.routeParams': 'Route params',
  'common.todo': 'To do',
  'common.cancel': 'Cancel',
  'common.done': 'Done',
  'common.back': 'Back',
  'common.moreActions': 'More actions',

  // Tab bar
  'tab.library': 'Library',
  'tab.import': 'Import',
  'tab.settings': 'Settings',

  // 1 Library
  'library.heading': 'My library',
  'library.stats': '{videos} videos · {photos} photos',
  'library.search': 'Search',
  'library.filterAll': 'All',
  'library.filterVideo': 'Videos',
  'library.filterPhoto': 'Photos',
  'library.foldersSection': 'Folders',
  'library.newFolderAction': 'New',
  'library.folderCount': '{count} items',
  'library.uncategorised': 'Uncategorised',
  'library.lockedFolder': 'Private folder',
  'library.errorTitle': 'Could not read the library',
  'library.errorBody':
    'The database would not open. Nothing has been lost: the records live in the app\'s own storage and the files are untouched.',
  'library.noFolders': 'No folders yet',
  'library.noFoldersBody':
    'Create one, or bring photos and videos in from the Import tab. Everything stays on this device.',
  'library.recentSection': 'Recently added',
  'library.noRecent': 'Nothing imported yet.',

  // 2 New folder
  'newFolder.title': 'New folder',
  'newFolder.nameLabel': 'Folder name',
  'newFolder.namePlaceholder': 'Family gathering',
  'newFolder.coverLabel': 'Cover photo (optional)',
  'newFolder.coverAction': 'Choose a photo as the cover',
  'newFolder.coverUnavailable':
    'Nothing to choose from yet. Import photos first, then set a cover from the folder.',
  'newFolder.privateTitle': 'Make it a private folder',
  'newFolder.privateHint': 'Fingerprint or face check before it opens',
  'newFolder.privateNotice':
    'The lock itself is not built yet (MVP item 8). The folder is marked private and will ask for a check once it is.',
  'newFolder.errorBody': 'Could not save the folder. Nothing was created.',
  'newFolder.create': 'Create',

  // 3 Folder contents

  // 4 Move to folder
  'moveTo.title': '4 Move to folder',
  'moveTo.desc': 'Pick a destination folder, or create a new one. Bottom sheet.',
  'moveTo.todo': [
    'Folder list showing the item count of each',
    '“New folder” entry at the top of the list',
    'Moving only changes Asset.folderId — files never move',
  ],
  'moveTo.confirm': 'Move here',

  // 5 Pick from gallery
  'picker.desc':
    'Choose photos and videos, set the destination folder, toggle “Delete originals after import”.',
  'picker.permissionTitle': 'Gallery access needed',
  'picker.permissionBody':
    'To import photos and videos the app has to read your gallery. Nothing leaves the device.',
  'picker.grant': 'Grant access',
  'picker.deniedBody':
    'Without gallery access there is nothing to import. You can turn it on in system settings.',
  'picker.openSettings': 'Open system settings',
  'picker.partialTitle': 'Only the items you picked are visible',
  'picker.partialBody':
    'Android is sharing just your selection. Everything else in the gallery stays hidden from this app. You can import what is here, or allow full access.',
  'picker.changeSelection': 'Change selection',
  'picker.allowAll': 'Allow all in settings',
  'picker.loading': 'Reading gallery...',
  'picker.empty': 'Nothing found in the gallery.',
  'picker.reload': 'Reload',
  'picker.loadingMore': 'Loading more...',
  'picker.allLoaded': 'That is the whole gallery.',
  'picker.errorTitle': 'Could not read the gallery',
  'picker.title': 'Pick from gallery',
  'picker.clear': 'Clear',
  'picker.selectedCount': '{count} selected',
  'picker.importTo': 'Import into',
  'picker.chooseFolder': 'Import into',
  'picker.newFolder': '+ New folder',
  'picker.deleteTitle': 'Delete the originals from the gallery',
  'picker.deleteHint':
    'After the copies are made and checked, Android asks you to confirm',
  'picker.importNone': 'Pick something to import',
  'picker.importCount': 'Import {count} items',
  'importing.title': 'Importing',
  'importing.finishedTitle': 'Import finished',
  'importing.keepForeground': 'Keep the app in the foreground until this is done',
  'importing.progressCount': '{done} of {total} done',
  'importing.stepCopy': '1 Copy and check',
  'importing.stepDelete': '2 Delete the originals',
  'importing.stageWaiting': 'Waiting',
  'importing.stageCopying': 'Copying',
  'importing.stageVerifying': 'Checking',
  'importing.stageDone': 'Done',
  'importing.stageFailed': 'Failed',
  'importing.cancel': 'Stop importing',
  'importing.stopping': 'Stopping after this file...',
  'importing.deleteNotice':
    'Once every copy is checked, Android shows its own confirmation before any original is removed. Nothing is deleted without it.',
  'importing.resultDeleted':
    '{imported} imported, {failed} failed. The originals have been removed from the gallery.',
  'importing.resultKept':
    '{imported} imported, {failed} failed. The originals are still in the gallery.',
  'importing.resultDeclined':
    '{imported} imported, {failed} failed. You declined the deletion, so the originals are still in the gallery. The copies are safely in.',
  'importing.resultUnsupported':
    '{imported} imported, {failed} failed. These originals are not gallery items, so Android cannot delete them on request; they are untouched.',
  'importing.resultCancelled':
    'Stopped. {imported} were imported before you stopped and are in the library; nothing was deleted.',

  // 6 Import in progress

  // 7 Video playback
  'player.untitled': 'Untitled',
  'player.speed': 'Speed',
  'player.play': 'Play',
  'player.pause': 'Pause',
  'player.replay': 'Play again',
  'player.seek': 'Seek',
  'player.errorTitle': 'Cannot play this video',
  'player.errorBody':
    'media3 has no decoder for this file on this device. The VLC engine, due in the second half of stage 1, is meant for exactly this case.',
  'player.engine': 'media3 / ExoPlayer',
  'player.engineBody':
    'The system engine. Subtitle and audio-track selection and the VLC fallback are not wired up yet.',

  // 8 Photo viewer
  'photo.surface': 'Photo',
  'photo.surfaceHint':
    'expo-image / fast-image\nPinch to zoom, downsample huge images',
  'photo.meta': 'File info · dimensions · size · imported',

  // 9 Private folder unlock
  'folder.counts': '{videos} videos · {photos} photos',
  'folder.emptyTitle': 'This folder is empty',
  'folder.emptyBody':
    'Nothing has been filed here yet. The Import tab brings photos and videos in from the gallery once that flow is built (MVP item 7).',
  'folder.errorTitle': 'Could not read this folder',
  'folder.errorBody':
    'The database would not answer. The folder and its files are untouched.',
  'folder.todo': [
    'Long-press to multi-select, with the bottom action bar',
    '“Move to” and “Export to gallery” for the selection',
    'Rename and delete the folder itself; the design has no artboard for these',
    'Moving between folders only changes folderId — files never move',
  ],
  'unlock.title': '9 Unlock private folder',
  'unlock.desc':
    "Fingerprint or face unlock, with the app passcode as a fallback. On success we replace this screen with the folder, so Back doesn't land here again.",
  'unlock.todo': [
    'Wire up biometrics (fingerprint / face)',
    'Fallback path: app passcode',
    'Keys live in the Android Keystore',
    'Limit failed attempts',
    'Private folder contents stay out of library search',
  ],
  'unlock.confirm': 'Unlock → open folder',

  // 10 Settings
  'settings.title': '10 Settings',
  'settings.desc': 'Security, playback, storage, about.',
  'settings.language': 'Language',
  'settings.languageHint':
    'Applies immediately and is remembered the next time you open the app.',
  'settings.todo': [
    'Security: biometric lock, app passcode, private folders',
    'Playback: default decoder, remember speed, subtitle style',
    'Storage: usage stats, export back to gallery, clear cache',
    'About: version, VLC LGPL attribution (required before release)',
    'Prominent warning: uninstalling the app deletes everything in private storage',
  ],
} as const;

const zh: Record<keyof typeof en, string | readonly string[]> = {
  'common.routeParams': '路由参数',
  'common.todo': '待实现',
  'common.cancel': '取消',
  'common.done': '完成',
  'common.back': '返回',
  'common.moreActions': '更多操作',

  'tab.library': '资源库',
  'tab.import': '导入',
  'tab.settings': '设置',

  'library.heading': '我的资源库',
  'library.stats': '{videos} 个视频 · {photos} 张照片',
  'library.search': '搜索',
  'library.filterAll': '全部',
  'library.filterVideo': '视频',
  'library.filterPhoto': '照片',
  'library.foldersSection': '文件夹',
  'library.newFolderAction': '新建',
  'library.folderCount': '{count} 项',
  'library.uncategorised': '未分类',
  'library.lockedFolder': '私密文件夹',
  'library.errorTitle': '读不到资源库',
  'library.errorBody':
    '数据库没能打开。内容没有丢失:记录存在 App 私有目录里,文件也原封不动。',
  'library.noFolders': '还没有文件夹',
  'library.noFoldersBody':
    '新建一个,或者从「导入」页把照片和视频搬进来。所有内容都留在这台设备上。',
  'library.recentSection': '最近添加',
  'library.noRecent': '还没有导入任何内容。',

  'newFolder.title': '新建文件夹',
  'newFolder.nameLabel': '文件夹名称',
  'newFolder.namePlaceholder': '家庭聚会',
  'newFolder.coverLabel': '封面照片(可选)',
  'newFolder.coverAction': '选择照片作为封面',
  'newFolder.coverUnavailable': '还没有可选的照片。先导入,再到文件夹里设封面。',
  'newFolder.privateTitle': '设为私密文件夹',
  'newFolder.privateHint': '打开前需要指纹或面部验证',
  'newFolder.privateNotice':
    '锁本身还没做(MVP 第 8 项)。文件夹会被标记为私密,等锁做好后才会真的要求验证。',
  'newFolder.errorBody': '文件夹没能保存,什么都没有创建。',
  'newFolder.create': '创建',


  'moveTo.title': '4 移动到文件夹',
  'moveTo.desc': '选目标文件夹,或直接新建一个。底部弹层。',
  'moveTo.todo': [
    '文件夹列表,显示每个的项目数',
    '列表顶部「新建文件夹」入口',
    '移动只改 Asset.folderId,不搬动真实文件',
  ],
  'moveTo.confirm': '移动到这里',

  'picker.desc': '选照片和视频,指定导入的文件夹,开关「导入后删除相册原件」。',
  'picker.permissionTitle': '需要相册权限',
  'picker.permissionBody':
    '要导入照片和视频,App 需要读取你的相册。所有内容都不会离开这台设备。',
  'picker.grant': '授予权限',
  'picker.deniedBody': '没有相册权限就没有可导入的内容。可以到系统设置里打开。',
  'picker.openSettings': '打开系统设置',
  'picker.partialTitle': '只能看到你选中的部分',
  'picker.partialBody':
    'Android 只把你挑的那些共享给了 App,相册里其余内容对本 App 不可见。你可以先导入这些,也可以改成完全授权。',
  'picker.changeSelection': '更改选择',
  'picker.allowAll': '到设置里允许全部',
  'picker.loading': '正在读取相册…',
  'picker.empty': '相册里没有内容。',
  'picker.reload': '重新加载',
  'picker.loadingMore': '正在加载更多…',
  'picker.allLoaded': '相册已经到底了。',
  'picker.errorTitle': '读取相册失败',
  'picker.title': '从相册选择',
  'picker.clear': '清空',
  'picker.selectedCount': '已选 {count} 项',
  'picker.importTo': '导入到',
  'picker.chooseFolder': '导入到',
  'picker.newFolder': '+ 新建文件夹',
  'picker.deleteTitle': '导入后从相册删除原件',
  'picker.deleteHint': '复制并校验完成后,系统会请你确认',
  'picker.importNone': '先选择要导入的内容',
  'picker.importCount': '导入 {count} 项',
  'importing.title': '正在导入',
  'importing.finishedTitle': '导入结束',
  'importing.keepForeground': '完成之前请保持 App 在前台',
  'importing.progressCount': '已完成 {done} / {total}',
  'importing.stepCopy': '1 复制并校验',
  'importing.stepDelete': '2 删除相册原件',
  'importing.stageWaiting': '等待中',
  'importing.stageCopying': '复制中',
  'importing.stageVerifying': '校验中',
  'importing.stageDone': '完成',
  'importing.stageFailed': '失败',
  'importing.cancel': '停止导入',
  'importing.stopping': '当前文件结束后停止…',
  'importing.deleteNotice':
    '每一份复制都校验通过后,系统会弹出它自己的确认框,才会删除原件。没有这一步,什么都不会被删。',
  'importing.resultDeleted': '成功 {imported} 项,失败 {failed} 项。相册原件已删除。',
  'importing.resultKept': '成功 {imported} 项,失败 {failed} 项。相册原件仍在。',
  'importing.resultDeclined':
    '成功 {imported} 项,失败 {failed} 项。你拒绝了删除,相册原件仍在,复制的副本已经安全入库。',
  'importing.resultUnsupported':
    '成功 {imported} 项,失败 {failed} 项。这些原件不是相册项目,系统无法按请求删除,它们原封不动。',
  'importing.resultCancelled':
    '已停止。停止前成功导入 {imported} 项,已经在资源库里;没有删除任何东西。',


  'player.untitled': '未命名',
  'player.speed': '倍速',
  'player.play': '播放',
  'player.pause': '暂停',
  'player.replay': '重新播放',
  'player.seek': '拖动进度',
  'player.errorTitle': '无法播放此视频',
  'player.errorBody':
    '这台设备上的 media3 没有对应解码器。阶段一后半段接入的 VLC 内核正是为这种情况准备的。',
  'player.engine': 'media3 / ExoPlayer',
  'player.engineBody': '系统内核。字幕、音轨选择和 VLC 兜底都还没接。',

  'photo.surface': '照片',
  'photo.surfaceHint': 'expo-image / fast-image\n双指缩放,超大图降采样',
  'photo.meta': '文件信息 · 尺寸 · 大小 · 导入时间',

  'folder.counts': '{videos} 个视频 · {photos} 张照片',
  'folder.emptyTitle': '这个文件夹是空的',
  'folder.emptyBody':
    '还没有任何内容归到这里。等导入流程做好(MVP 第 7 项),就能从「导入」页把相册里的照片和视频搬进来。',
  'folder.errorTitle': '读不到这个文件夹',
  'folder.errorBody': '数据库没有响应。文件夹和里面的文件都原封不动。',
  'folder.todo': [
    '长按进入多选,底部操作条',
    '对选中项「移动到」和「导出到相册」',
    '文件夹自身的重命名和删除;设计稿里没有这两项的画板',
    '移动文件夹只改 folderId,不搬动真实文件',
  ],
  'unlock.title': '9 私密文件夹验证',
  'unlock.desc':
    '指纹或面部解锁,可改用 App 密码。验证通过后会 replace 成文件夹内容,返回时不会退回这一屏。',
  'unlock.todo': [
    '接入生物识别(指纹 / 面部)',
    '降级路径:App 密码',
    '密钥放 Android Keystore',
    '验证失败次数限制',
    '私密文件夹内容不出现在资源库搜索中',
  ],
  'unlock.confirm': '验证通过 → 进入文件夹',

  'settings.title': '10 设置',
  'settings.desc': '安全、播放、存储、关于。',
  'settings.language': '语言',
  'settings.languageHint': '立即生效,下次打开 App 时会记住这个选择。',
  'settings.todo': [
    '安全:生物识别锁开关、App 密码、私密文件夹',
    '播放:默认解码引擎、倍速记忆、字幕样式',
    '存储:占用统计、导出回相册、清理缓存',
    '关于:版本号、VLC 的 LGPL 来源说明(上架必需)',
    '显著提示:卸载 App 会丢失私有目录内全部文件',
  ],
};

export type TranslationKey = keyof typeof en;

/** The keys whose value is a string */
export type StringKey = {
  [K in TranslationKey]: (typeof en)[K] extends readonly string[] ? never : K;
}[TranslationKey];

/** The keys whose value is an array of strings */
export type ListKey = {
  [K in TranslationKey]: (typeof en)[K] extends readonly string[] ? K : never;
}[TranslationKey];

export const dictionaries: Record<
  Lang,
  Record<TranslationKey, string | readonly string[]>
> = { en, zh };
