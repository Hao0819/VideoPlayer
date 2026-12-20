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
  'common.comicMode': 'Comic mode',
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
  'library.folderCountNested': '{folders} folders \u00b7 {items}',
  'library.uncategorised': 'Uncategorised',
  'library.pinnedFolder': 'Pinned to the top',
  'library.folderMenu': 'Folder options',
  'library.pickedCount': '{count} picked',
  'library.moveFolders': 'Move',
  'library.lockedFolder': 'Private folder',
  'library.actionFailed': 'That did not go through',
  'library.lockedTitle': 'Locked folder',
  'library.lockUncheckable':
    'This phone has no fingerprint and no screen lock, so there is nothing to check you against. Open it and take its lock off from the menu inside.',
  'library.errorTitle': 'Could not read the library',
  'library.errorBody':
    'The database would not open. Nothing has been lost: the records live in the app\'s own storage and the files are untouched.',
  'library.noFolders': 'No folders yet',
  'library.noFoldersBody':
    'Create one, or bring photos and videos in from the Import tab. Everything stays on this device.',
  'library.searchPlaceholder': 'Search by file name',
  'library.searchClose': 'Close search',
  'library.resultsSection': 'Results',
  'library.noResults': 'Nothing matches that name.',

  // 2 New folder
  'newFolder.inside': 'Inside \u201C{name}\u201D',
  'newFolder.title': 'New folder',
  'newFolder.nameLabel': 'Folder name',
  'newFolder.namePlaceholder': 'Family gathering',
  'newFolder.coverLabel': 'Cover photo (optional)',
  'newFolder.coverAction': 'Choose a photo as the cover',
  'newFolder.coverUnavailable':
    'Nothing to choose from yet. Import photos first, then set a cover from the folder.',
  'newFolder.privateTitle': 'Make it a private folder',
  'newFolder.privateHint': "The phone's own check before it opens",
  'newFolder.privateNotice':
    "It asks for whatever this phone is set up to accept: a fingerprint or face if one is enrolled, otherwise the screen PIN, pattern or password. For as long as it is private its contents are left out of the library counts, the recent list and search, whether or not it is open.",
  'newFolder.errorBody': 'Could not save the folder. Nothing was created.',
  'newFolder.create': 'Create',

  // 3 Folder contents

  // 4 Move to folder
  'moveTo.title': 'Move to folder',
  'moveTo.folderTitle': 'Move folder',
  'moveTo.foldersSubtitle': 'Choose where these {count} folders go.',
  'moveTo.folderSubtitle': 'Choose where \u201C{name}\u201D goes.',
  'moveTo.top': 'Top level',
  'moveTo.moveFolderHere': 'Move here',
  'moveTo.intoSelf': 'A folder cannot go inside itself.',
  'moveTo.subtitle': '{count} items selected',
  'moveTo.newFolder': '+ New folder',
  'moveTo.moveHere': 'Move here',
  'moveTo.copyHere': 'Copy here',
  'moveTo.putHere': 'Put it in \u201C{name}\u201D',
  'moveTo.alreadyHere': 'Already in \u201C{name}\u201D.',
  'moveTo.noSubfolders': 'No folders inside this one.',
  'moveTo.search': 'Search folders',
  'moveTo.noMatch': 'No folder matches \u201C{query}\u201D.',
  'moveTo.noFolders': 'No folders yet. Create one to move these into.',
  'moveTo.failed': 'The move did not go through. Nothing was moved.',
  'photo.stripMode': 'One continuous strip',
  'photo.setCover': 'Set as folder cover',
  'photo.moveTo': 'Move to folder',
  'photo.coverSet': 'Folder cover updated',
  'photo.coverFailed': 'Could not set the cover',
  'folder.selectedCount': '{count} selected',
  'folder.selectHint': 'Tap to pick and unpick; long press started this',
  'folder.moveSelection': 'Move to folder',
  'folder.export': 'Export to gallery',
  'folder.delete': 'Delete',
  'folder.selectAll': 'All',
  'folder.makePrivate': 'Lock this folder',
  'folder.makeOpen': 'Remove the lock',
  'folder.nowPrivate':
    'Locked. It asks before it opens, and stays off the library page.',
  'folder.nowOpen': 'Unlocked. It shows on the library page again.',
  'folder.privateFailed': 'Could not change the lock',
  'folder.lockNeedsEnrolment':
    'Set up a fingerprint, or a screen PIN or pattern, in the phone settings first. Without one there would be no way to open this folder again.',
  'folder.lockNoHardware':
    'This phone has no fingerprint or face hardware the app can use.',
  'folder.lockUnavailable':
    'The phone will not verify anyone right now, so this folder would not reopen. It reported: {reason}',
  'folder.reverse': 'Reverse the order',
  'folder.pinFailed': 'Could not change the pin.',
  'folder.pin': 'Pin to the top',
  'folder.unpin': 'Stop pinning',
  'folder.newSubfolder': 'New folder in here',
  'folder.moveFolder': 'Move this folder\u2026',
  'folder.sortByName': 'Sort by file name',
  'folder.sortedByName': 'Sorted by file name.',
  'folder.sortFailed': 'Could not sort this folder.',
  'folder.setCover': 'Set folder cover',
  'folder.chooseCover': 'Choose a cover',
  'folder.chooseCoverHint': 'Tap an item to use it as the cover.',
  'folder.coverSet': 'Folder cover updated',
  'folder.coverFailed': 'Could not set the cover',
  'folder.rename': 'Rename folder',
  'folder.renameConfirm': 'Rename',
  'folder.renameFailed': 'Could not rename the folder.',
  'folder.whereIs': 'Where this folder is',
  'folder.whereIsBody':
    'In the library: {path}\n\nA folder here is a label, not a directory. Every file the app holds sits together in one directory, whichever folder it is filed under:\n\n{dir}\n\nThat is the app\u2019s private storage. No other app and no file manager can open it; moving a file between folders changes only its label, and never moves anything on disk. To get a file out, use "Export to gallery".',
  'folder.whereIsFailed': 'Could not work out where this folder is.',
  'folder.deleteFolder': 'Delete folder',
  'folder.deleteFolderTitle': 'Delete "{name}"?',
  'folder.deleteFolderBody':
    'Only the folder goes. Its items move to Uncategorised and any folders inside it move to the top level; no file is deleted.',
  'folder.deleteFolderConfirm': 'Delete the folder',
  'folder.deleteFolderFailed': 'Could not delete the folder.',
  'folder.exporting': 'Copying back to the gallery...',
  'folder.exported': '{ok} exported, {failed} failed. The app keeps its copies.',
  'folder.exportedToDownloads':
    '{ok} exported, {failed} failed. {downloads} of them went to Downloads rather than the gallery, which does not take their format.',
  'folder.exportedWithSkips':
    '{ok} exported, {failed} failed, {skipped} skipped: this build cannot read their format, so there is no safe name to give them.',
  'folder.exportFailed': 'The export did not run. Nothing left the app.',
  'folder.deleteTitle': 'Delete {count} items?',
  'folder.deleteBody':
    'The files are removed from the app and cannot be brought back. Where the gallery original was deleted at import, this is the only copy. Export to the gallery first if you want to keep them.',
  'folder.deleteConfirm': 'Delete for good',
  'folder.deleted': '{ok} deleted, {failed} failed.',
  'folder.deleteFailed': 'Nothing was deleted.',
  'player.autoplay': 'Play the next video',
  'player.autoplayOn':
    'On. Finishing a video starts the next one in this folder.',
  'player.autoplayOff': 'Off. A video that finishes stays finished.',
  'player.setCover': 'Set as folder cover',
  'player.moveTo': 'Move to folder',
  'player.convert': 'Convert to mp4 (seekable copy)',
  'convert.title': 'Converting to mp4',
  'convert.finishedTitle': 'Conversion finished',
  'convert.starting': 'Starting...',
  'convert.keepOpen':
    'Keep the app open and the screen on until this is done. A big file takes several minutes. The original is not touched.',
  'convert.stop': 'Stop',
  'convert.stopping': 'Stopping...',
  'convert.done':
    'The mp4 is in the same folder, named with "(mp4)". Play it and check it before deciding about the original.',
  'convert.originalKept': 'The original is still there. Nothing was deleted.',
  'convert.cancelled': 'Stopped. The unfinished file was removed; the original is untouched.',
  'convert.failedSpace':
    'Not enough free space. The copy needs about as much room as the original.',
  'convert.failedUnavailable':
    'This build cannot convert, or the video is no longer in the library.',
  'convert.failedTooSmall':
    'The result came out far smaller than the original, so it was discarded. The original is untouched.',
  'convert.failedNoLength':
    'The result could not report how long it is, so it was discarded. The original is untouched.',
  'convert.failedNoConfig':
    'The result had no decoder settings and would have played as a green, broken picture, so it was discarded. The original is untouched.',
  'convert.failedError':
    'The conversion failed and the unfinished file was removed. The original is untouched.',
  'player.coverSet': 'Folder cover updated',
  'player.coverFailed': 'Could not set the cover',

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
  'picker.fromZip': 'Import a zip instead',
  'picker.fromZipHint':
    'Pick a zip off the phone. The pictures and videos inside it are imported; everything else is skipped.',
  'picker.importTo': 'Import into',
  'picker.chooseFolder': 'Import into',
  'picker.newFolder': '+ New folder',
  'picker.deleteTitle': 'Delete the originals from the gallery',
  'picker.deleteHint':
    'After the copies are made and checked, Android asks you to confirm',
  'picker.importNone': 'Pick something to import',
  'picker.importCount': 'Import {count} items',
  'importing.title': 'Importing',
  'importing.filingTitle': 'How should these go in?',
  'importing.filingBody':
    'An archive can bring its own folders with it, or everything in it can go to one place and be filed afterwards.',
  'importing.filingStructure': 'Build the folders it has inside',
  'importing.filingFlat': 'Keep it all in one place',
  'importing.fileThese': 'Put these {count} in a folder\u2026',
  'importing.finishedTitle': 'Import finished',
  'importing.keepForeground': 'Keep the app in the foreground until this is done',
  'importing.unpacking': 'Unpacking the archive...',
  'importing.zipOutOfSpace':
    'The phone ran out of room part way through unpacking, so this stopped. What had already come out is listed; free some space and share the archive again for the rest.',
  'importing.zipNoMedia': 'That archive had no pictures or videos in it.',
  'importing.zipUnreadable':
    'Nothing could be read from that archive. It may be password protected.',
  'importing.zipSkipped':
    '{skipped} entries were not pictures or videos, and {failed} could not be read.',
  'importing.progressCount': '{done} of {total} done',
  'importing.stepCopy': '1 Copy and check',
  'importing.stepDelete': '2 Delete the originals',
  'importing.stageWaiting': 'Waiting',
  'importing.stageCopying': 'Copying',
  'importing.stageVerifying': 'Checking',
  'importing.stageDone': 'Done',
  'player.fileInfo': 'Where this file is',
  'player.fileInfoBody':
    'Name: {name}\nSize: {size}\nStored at: {path}\n\nThis is the app\u2019s own private folder. Other apps and the file manager cannot open it. To get the file out, use Export to gallery.',
  'player.fileInfoUnknown': 'unknown',
  'player.jumpBack': '{seconds}s back',
  'player.jumpForward': '{seconds}s forward',
  'importing.stageFailed': 'Failed',
  'importing.errorMissing':
    'The file is no longer on this phone, so it cannot be copied. The gallery still lists it, which usually means it is in the cloud: download it in the gallery first, then import it again.',
  'importing.errorEmpty': 'The copy came out empty, so it was discarded.',
  'importing.errorSize':
    'The copy was not the same size as the original, so it was discarded.',
  'importing.errorNoSpace': 'There is not enough free space on the phone.',
  'importing.cancel': 'Stop importing',
  'importing.stopping': 'Stopping after this file...',
  'importing.stoppingHint':
    'Finishing the file in progress. A large video can take a little while to copy.',
  'importing.shareNoFile':
    'The share arrived, but it carried no file. Try sending it again from the other app, or save it to the phone first and import it from here.',
  'importing.shareRejected':
    '{count} shared item(s) could not be recognised as a picture, a video or a zip (type: {types}), so they were skipped.',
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
  'player.fullscreen': 'Full screen',
  'player.exitFullscreen': 'Leave full screen',
  'player.surfaceHint': 'Tap for the controls, double tap to pause',
  'player.upNext': 'Also in this folder',
  'player.play': 'Play',
  'player.pause': 'Pause',
  'player.replay': 'Play again',
  'player.seek': 'Seek',
  'player.errorTitle': 'Cannot play this video',
  'player.errorBody':
    'This phone has no decoder for it, so it will not play here. AV1 is the usual reason: this chipset has no hardware support for it. The file itself is undamaged and still exports to the gallery.',

  // 8 Photo viewer

  // 9 Private folder unlock
  'folder.countsWithFolders':
    '{folders} folders \u00b7 {videos} videos \u00b7 {photos} photos',
  'folder.counts': '{videos} videos · {photos} photos',
  'folder.emptyTitle': 'This folder is empty',
  'folder.emptyBody':
    'Nothing has been filed here yet. Bring photos and videos in from the Import tab, share them in from the gallery, or move them here from another folder.',
  'folder.errorTitle': 'Could not read this folder',
  'folder.errorBody':
    'The database would not answer. The folder and its files are untouched.',
  'unlock.promptTitle': 'Unlock',
  'unlock.promptSubtitle': 'to open {name}',
  'unlock.refused': 'Not unlocked. Try again, or go back.',
  'unlock.lockout':
    'Too many tries. The phone is holding this shut for a while; try again shortly.',
  'unlock.interrupted': 'The check was interrupted. Tap the folder again.',
  'unlock.failedCode':
    'The check did not finish. The phone reported code {code}.',
  'unlock.openAnyway': 'Open it anyway',

  // 10 Settings
  'settings.title': 'Settings',
  'settings.desc': 'Language, what has come in lately, and what this app does with your files.',
  'settings.storage': 'Free up space',
  'settings.storageHint':
    'Deletes leftovers from stopped imports and thumbnails of items that are gone. Your files are not touched.',
  'settings.storageWorking': 'Looking\u2026',
  'settings.storageFreed': 'Freed {size} from {count} files.',
  'settings.storageNothing': 'Nothing to clear.',
  'settings.recent': 'Recently added',
  'settings.recentHint': 'Everything imported lately, newest first',
  'recent.title': 'Recently added',
  'recent.empty': 'Nothing has been imported yet.',
  'settings.language': 'Language',
  'settings.languageHint':
    'Applies immediately and is remembered the next time you open the app.',
  'settings.todo': [
    'Storage: how much room the library takes, and clearing thumbnails',
    'Playback: remember the speed between videos',
    'About: version number',
    'Prominent warning: uninstalling the app deletes everything in private storage',
  ],
} as const;

const zh: Record<keyof typeof en, string | readonly string[]> = {
  'common.routeParams': '路由参数',
  'common.todo': '待实现',
  'common.cancel': '取消',
  'common.done': '完成',
  'common.back': '返回',
  'common.comicMode': '漫画模式',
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
  'library.folderCountNested': '{folders} 个文件夹 \u00b7 {items}',
  'library.uncategorised': '未分类',
  'library.pinnedFolder': '已置顶',
  'library.folderMenu': '文件夹操作',
  'library.pickedCount': '已选 {count} 个',
  'library.moveFolders': '移动',
  'library.lockedFolder': '私密文件夹',
  'library.actionFailed': '这一步没有成功',
  'library.lockedTitle': '已加锁的文件夹',
  'library.lockUncheckable':
    '这台手机没有指纹,也没有锁屏密码,没有东西可以用来验证你的身份。可以直接打开,然后在里面的菜单取消加锁。',
  'library.errorTitle': '读不到资源库',
  'library.errorBody':
    '数据库没能打开。内容没有丢失:记录存在 App 私有目录里,文件也原封不动。',
  'library.noFolders': '还没有文件夹',
  'library.noFoldersBody':
    '新建一个,或者从「导入」页把照片和视频搬进来。所有内容都留在这台设备上。',
  'library.searchPlaceholder': '按文件名搜索',
  'library.searchClose': '关闭搜索',
  'library.resultsSection': '搜索结果',
  'library.noResults': '没有匹配这个名字的文件。',

  'newFolder.inside': '建在「{name}」里面',
  'newFolder.title': '新建文件夹',
  'newFolder.nameLabel': '文件夹名称',
  'newFolder.namePlaceholder': '家庭聚会',
  'newFolder.coverLabel': '封面照片(可选)',
  'newFolder.coverAction': '选择照片作为封面',
  'newFolder.coverUnavailable': '还没有可选的照片。先导入,再到文件夹里设封面。',
  'newFolder.privateTitle': '设为私密文件夹',
  'newFolder.privateHint': '打开前需要通过手机自己的验证',
  'newFolder.privateNotice':
    '会按这台手机设置过的方式验证:录了指纹或面部就用那个,否则用锁屏密码、图案或 PIN。只要它还是私密的,里面的内容就不会计入资源库的数量,也不会出现在最近添加和搜索结果里,和有没有打开无关。',
  'newFolder.errorBody': '文件夹没能保存,什么都没有创建。',
  'newFolder.create': '创建',


  'moveTo.title': '移动到文件夹',
  'moveTo.folderTitle': '移动文件夹',
  'moveTo.foldersSubtitle': '选这 {count} 个文件夹要放到哪里。',
  'moveTo.folderSubtitle': '选择「{name}」要放到哪里。',
  'moveTo.top': '最上层',
  'moveTo.moveFolderHere': '移到这里',
  'moveTo.intoSelf': '文件夹不能放进它自己里面。',
  'moveTo.subtitle': '已选 {count} 项',
  'moveTo.newFolder': '+ 新建文件夹',
  'moveTo.moveHere': '移动到这里',
  'moveTo.copyHere': '复制到这里',
  'moveTo.putHere': '放进「{name}」',
  'moveTo.alreadyHere': '已经在「{name}」里了。',
  'moveTo.noSubfolders': '这个文件夹里没有别的文件夹。',
  'moveTo.search': '搜索文件夹',
  'moveTo.noMatch': '没有文件夹匹配「{query}」。',
  'moveTo.noFolders': '还没有文件夹。先建一个,再把这些移进去。',
  'moveTo.failed': '移动没有成功,什么都没动。',
  'photo.stripMode': '连续滚动',
  'photo.setCover': '设为文件夹封面',
  'photo.moveTo': '移动到文件夹',
  'photo.coverSet': '封面已更新',
  'photo.coverFailed': '设置封面失败',
  'folder.selectedCount': '已选 {count} 项',
  'folder.selectHint': '点按选中或取消;刚才的长按开启了多选',
  'folder.moveSelection': '移动到文件夹',
  'folder.export': '导出到相册',
  'folder.delete': '删除',
  'folder.selectAll': '全部',
  'folder.makePrivate': '加锁',
  'folder.makeOpen': '取消加锁',
  'folder.nowPrivate': '已加锁。打开前会验证,内容也不再出现在资源库页。',
  'folder.nowOpen': '已取消加锁,会重新显示在资源库页。',
  'folder.privateFailed': '加锁状态没能改成',
  'folder.lockNeedsEnrolment':
    '请先在手机设置里录入指纹,或设置锁屏密码/图案。没有的话这个文件夹将没有办法再打开。',
  'folder.lockNoHardware': '这台手机没有 App 能用的指纹或人脸硬件。',
  'folder.lockUnavailable':
    '手机现在不肯验证任何人,加了锁就打不开了。它给出的原因是:{reason}',
  'folder.reverse': '反转顺序',
  'folder.pinFailed': '置顶没有改成。',
  'folder.pin': '置顶',
  'folder.unpin': '取消置顶',
  'folder.newSubfolder': '在这里新建文件夹',
  'folder.moveFolder': '移动这个文件夹…',
  'folder.sortByName': '按文件名排序',
  'folder.sortedByName': '已按文件名排序。',
  'folder.sortFailed': '这个文件夹排序失败。',
  'folder.setCover': '设置封面',
  'folder.chooseCover': '选一项作为封面',
  'folder.chooseCoverHint': '点一下任意一项,把它设成这个文件夹的封面。',
  'folder.coverSet': '封面已更新',
  'folder.coverFailed': '设置封面失败',
  'folder.rename': '重命名文件夹',
  'folder.renameConfirm': '重命名',
  'folder.renameFailed': '重命名失败。',
  'folder.whereIs': '存放位置',
  'folder.whereIsBody':
    '在资源库里:{path}\n\n这里的文件夹只是一个标签,不是磁盘上的目录。App 里所有文件都放在同一个目录下,不管它被分到哪个文件夹:\n\n{dir}\n\n这是本 App 的私有目录,其他 App 和文件管理器都打不开。把文件在文件夹之间移动,改的只是它的标签,磁盘上什么都没动。要把文件取出来,请用「导出到相册」。',
  'folder.whereIsFailed': '查不到这个文件夹的位置。',
  'folder.deleteFolder': '删除文件夹',
  'folder.deleteFolderTitle': '删除「{name}」?',
  'folder.deleteFolderBody':
    '只删文件夹本身。里面的文件会回到「未分类」,里面的文件夹会回到最上层,不会删掉任何文件。',
  'folder.deleteFolderConfirm': '删除文件夹',
  'folder.deleteFolderFailed': '删除文件夹失败。',
  'folder.exporting': '正在复制回相册…',
  'folder.exported': '成功 {ok} 项,失败 {failed} 项。App 里的副本仍然保留。',
  'folder.exportedToDownloads':
    '成功 {ok} 项,失败 {failed} 项。其中 {downloads} 项相册不收这个格式,已放进「下载」。',
  'folder.exportedWithSkips':
    '成功 {ok} 项,失败 {failed} 项,跳过 {skipped} 项:这个版本读不出它们的格式,没法安全命名。',
  'folder.exportFailed': '导出没有执行,没有任何东西离开 App。',
  'folder.deleteTitle': '删除 {count} 项?',
  'folder.deleteBody':
    '文件会从 App 里移除,无法恢复。如果导入时删掉了相册原件,这就是唯一一份。想留的话先导出到相册。',
  'folder.deleteConfirm': '永久删除',
  'folder.deleted': '已删除 {ok} 项,失败 {failed} 项。',
  'folder.deleteFailed': '没有删除任何东西。',
  'player.autoplay': '自动播下一个',
  'player.autoplayOn': '已开启。播完会接着播这个文件夹里的下一个视频。',
  'player.autoplayOff': '已关闭。播完就停在那里。',
  'player.setCover': '设为文件夹封面',
  'player.moveTo': '移动到文件夹',
  'player.convert': '转成 mp4(可拖进度的副本)',
  'convert.title': '正在转成 mp4',
  'convert.finishedTitle': '转换结束',
  'convert.starting': '准备中…',
  'convert.keepOpen':
    '完成之前请保持 App 打开、屏幕常亮。大文件要几分钟。原文件不会被动。',
  'convert.stop': '停止',
  'convert.stopping': '正在停止…',
  'convert.done':
    'mp4 已放在同一个文件夹,名字后面带「(mp4)」。先播放检查,再决定原文件要不要留。',
  'convert.originalKept': '原文件还在,什么都没有删。',
  'convert.cancelled': '已停止。没完成的文件已删除,原文件没动。',
  'convert.failedSpace': '剩余空间不够。副本需要和原文件差不多大的空间。',
  'convert.failedUnavailable': '这个版本不能转换,或者这个视频已经不在资料库里。',
  'convert.failedTooSmall':
    '转出来的文件比原文件小太多,已丢弃。原文件没动。',
  'convert.failedNoLength': '转出来的文件读不出时长,已丢弃。原文件没动。',
  'convert.failedNoConfig':
    '转出来的文件缺少解码设置,播放会是绿色花屏,所以已丢弃。原文件没动。',
  'convert.failedError': '转换失败,没完成的文件已删除。原文件没动。',
  'player.coverSet': '封面已更新',
  'player.coverFailed': '设置封面失败',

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
  'picker.fromZip': '改为导入压缩包',
  'picker.fromZipHint':
    '从手机里选一个 zip。里面的图片和视频会被导入，其余跳过。',
  'picker.importTo': '导入到',
  'picker.chooseFolder': '导入到',
  'picker.newFolder': '+ 新建文件夹',
  'picker.deleteTitle': '导入后从相册删除原件',
  'picker.deleteHint': '复制并校验完成后,系统会请你确认',
  'picker.importNone': '先选择要导入的内容',
  'picker.importCount': '导入 {count} 项',
  'importing.title': '正在导入',
  'importing.filingTitle': '这些要怎么放进来?',
  'importing.filingBody':
    '压缩包可以把里面的文件夹一起带进来,也可以全部放到一个地方,之后再分。',
  'importing.filingStructure': '按里面的文件夹建',
  'importing.filingFlat': '全部放在一起',
  'importing.fileThese': '把这 {count} 项放进文件夹…',
  'importing.finishedTitle': '导入结束',
  'importing.keepForeground': '完成之前请保持 App 在前台',
  'importing.unpacking': '正在解压…',
  'importing.zipOutOfSpace':
    '解压到一半手机空间不够,就停下了。已经解出来的在下面;腾出一些空间再分享一次,剩下的就能进来。',
  'importing.zipNoMedia': '这个压缩包里没有图片或视频。',
  'importing.zipUnreadable': '这个压缩包读不出任何内容,可能设了密码。',
  'importing.zipSkipped': '{skipped} 个条目不是图片或视频,{failed} 个读不出来。',
  'importing.progressCount': '已完成 {done} / {total}',
  'importing.stepCopy': '1 复制并校验',
  'importing.stepDelete': '2 删除相册原件',
  'importing.stageWaiting': '等待中',
  'importing.stageCopying': '复制中',
  'importing.stageVerifying': '校验中',
  'importing.stageDone': '完成',
  'player.fileInfo': '文件存放位置',
  'player.fileInfoBody':
    '文件名:{name}\n大小:{size}\n位置:{path}\n\n这是本 App 的私有目录,其他 App 和文件管理器打不开。要把文件取出来,请用「导出到相册」。',
  'player.fileInfoUnknown': '未知',
  'player.jumpBack': '后退 {seconds} 秒',
  'player.jumpForward': '前进 {seconds} 秒',
  'importing.stageFailed': '失败',
  'importing.errorMissing':
    '这个文件已经不在手机上了,所以无法复制。相册里还留着它的记录,通常说明它在云端:请先在相册里把它下载到手机,再重新导入。',
  'importing.errorEmpty': '复制出来的文件是空的,已丢弃。',
  'importing.errorSize': '复制出来的文件和原件大小不一致,已丢弃。',
  'importing.errorNoSpace': '手机的可用空间不够。',
  'importing.cancel': '停止导入',
  'importing.stopping': '当前文件结束后停止…',
  'importing.stoppingHint':
    '正在完成当前文件。较大的视频需要一点时间才能复制完。',
  'importing.shareNoFile':
    '分享到了这里,但里面没有文件。可以在原来那个 App 里再发一次,或者先存到手机再从这里导入。',
  'importing.shareRejected':
    '分享来的 {count} 个项目无法识别为图片、视频或 zip(类型:{types}),已跳过。',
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
  'player.fullscreen': '全屏',
  'player.exitFullscreen': '退出全屏',
  'player.surfaceHint': '点一下出控件,点两下暂停',
  'player.upNext': '同一文件夹里的其他内容',
  'player.play': '播放',
  'player.pause': '暂停',
  'player.replay': '重新播放',
  'player.seek': '拖动进度',
  'player.errorTitle': '无法播放此视频',
  'player.errorBody':
    '这台手机没有对应的解码器,所以在这里播不了。最常见的原因是 AV1 —— 这颗芯片没有 AV1 硬件解码。文件本身没有损坏,仍然可以导出到相册。',


  'folder.countsWithFolders': '{folders} 个文件夹 · {videos} 个视频 · {photos} 张照片',
  'folder.counts': '{videos} 个视频 · {photos} 张照片',
  'folder.emptyTitle': '这个文件夹是空的',
  'folder.emptyBody':
    '还没有任何内容归到这里。可以从「导入」页搬进来,或者在相册里分享到这个 App,也可以从别的文件夹移过来。',
  'folder.errorTitle': '读不到这个文件夹',
  'folder.errorBody': '数据库没有响应。文件夹和里面的文件都原封不动。',
  'unlock.promptTitle': '验证身份',
  'unlock.promptSubtitle': '以打开「{name}」',
  'unlock.refused': '没有通过验证。可以再试一次,或者返回。',
  'unlock.lockout': '试的次数太多,手机暂时锁住了验证。过一会儿再试。',
  'unlock.interrupted': '验证被中断了,再点一次这个文件夹。',
  'unlock.failedCode': '验证没有完成。手机给出的代码是 {code}。',
  'unlock.openAnyway': '直接打开',

  'settings.title': '设置',
  'settings.desc': '语言、最近导入的内容,以及这个 App 怎么处理你的文件。',
  'settings.storage': '清理占用空间',
  'settings.storageHint':
    '清掉中断的导入留下的临时文件,以及已删项目的缩略图。不会动你的文件。',
  'settings.storageWorking': '正在查找…',
  'settings.storageFreed': '清出 {size},共 {count} 个文件。',
  'settings.storageNothing': '没有可清理的。',
  'settings.recent': '最近添加',
  'settings.recentHint': '最近导入的全部内容,新的在前',
  'recent.title': '最近添加',
  'recent.empty': '还没有导入任何内容。',
  'settings.language': '语言',
  'settings.languageHint': '立即生效,下次打开 App 时会记住这个选择。',
  'settings.todo': [
    '存储:占用统计,清理缩略图',
    '播放:记住上次的倍速',
    '关于:版本号',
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
