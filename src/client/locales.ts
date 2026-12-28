/** Client locale dictionaries for the plugin page patch list. */
export const en = {
  title: 'Patch list',
  summary: '{installed} of {total} installed',
  install: 'Install',
  restore: 'Restore',
  installed: 'Installed',
  notInstalled: 'Not installed',
  restartPending: 'Restart required',
  readOnlyAsarTag: 'Read-only archive',
  loading: 'Loading patch list',
  retry: 'Retry',
  details: 'Details',
  refresh: 'Refresh',
  empty: 'No patches are published in this build yet.',
  loadFailed: 'Could not load the patch list.',
  actionFailed: 'Operation failed.',
  appliesTo: 'Targets',
  restartBannerTitle: 'Restart DSH to finish applying changes',
  restartBannerBody: 'Files are updated on disk. Node keeps the previous modules in memory until DSH restarts.',
  readOnlyAsarHint:
    'Official packages live inside the read-only app.asar archive of this packaged Desktop build, so files cannot be patched in place.',
  dismissedRestart: 'Later',
  installedStatus: 'Installed "{title}". Restart DSH to apply.',
  restoredStatus: 'Restored "{title}". Restart DSH so the restored files load.',
  errorRestartHint: 'DSH is running an older server build. Restart DSH completely to load the new API routes.',
  errorAsarHint:
    'This official package is inside the packaged app.asar archive, which cannot be modified in place. Use a Web/CLI installation or an unpacked runtime directory.',
  errorHashHint:
    'The official file does not match the baseline for this DSH release. Restore patches or reinstall the matching official package before applying.',
  errorVersionHint:
    'This patch targets a different DSH version than the one currently running. Update the patch pack to match your DSH release.',
  errorConflictHint:
    'This patch overlaps or conflicts with an already installed patch. Restore the conflicting patch first.',
  errorAuthHint:
    'The current session is not allowed to change patches on this Host. Sign in as the Host owner and retry.',
  errorNetworkHint: 'Could not reach the DSH Host. Check that DSH is running, then retry.',
  errorUnknownHint: 'Review the error details below for more information.',
} as const

export const zh = {
  title: '补丁列表',
  summary: '已安装 {installed} / {total}',
  install: '安装',
  restore: '还原',
  installed: '已安装',
  notInstalled: '未安装',
  restartPending: '重启后生效',
  readOnlyAsarTag: '只读归档',
  loading: '正在读取补丁列表',
  retry: '重试',
  details: '查看详情',
  refresh: '刷新',
  empty: '当前版本暂未收录补丁。',
  loadFailed: '无法读取补丁列表',
  actionFailed: '操作未完成',
  appliesTo: '作用于',
  restartBannerTitle: '重启 DSH 使改动生效',
  restartBannerBody: '磁盘上的官方文件已更新，但运行中的进程仍在使用旧模块，完全重启后生效。',
  readOnlyAsarHint: '当前桌面端版本的官方包位于只读 app.asar 归档内，不支持直接改写文件，因此安装按钮不可用。',
  dismissedRestart: '稍后重启',
  installedStatus: '已安装「{title}」，重启 DSH 后生效。',
  restoredStatus: '已还原「{title}」，重启 DSH 后加载原始文件。',
  errorRestartHint: '当前 DSH 进程运行的还是旧版服务端代码，接口仍限制为 GET。请完全退出并重启 DSH，再重试安装。',
  errorAsarHint:
    '官方文件位于只读打包归档 app.asar 内，无法直接改写。请改用 Web/CLI 安装版、解包运行的桌面版，或自行从源码安装。',
  errorHashHint: '官方文件内容与当前 DSH 版本的原始基线不一致。请先还原已有补丁，或恢复对应版本的官方原文件后再试。',
  errorVersionHint: '补丁声明的 DSH 版本与当前运行版本不一致。请更新 dsh-patch-pack 到与你的 DSH 匹配的版本。',
  errorConflictHint: '该补丁与已安装的其他补丁存在区间重叠或互斥关系。请先还原冲突的补丁。',
  errorAuthHint: '当前登录身份无权修改此实例的补丁。请使用 Host 所有者身份登录后重试。',
  errorNetworkHint: '无法连接到 DSH 服务端。请确认 DSH 正在运行后重试。',
  errorUnknownHint: '可展开下方详情查看服务端返回的原始错误信息。',
} as const

export const dictionaries = { en, zh }
