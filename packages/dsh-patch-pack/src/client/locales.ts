/** Client locale dictionaries for the plugin page patch list. */
export const en = {
  title: 'DSH Patch Pack patch list',
  intro:
    'Each patch can be installed or restored independently. Installing takes effect after a DSH restart; restoring returns the official file to its original baseline.',
  install: 'Install',
  restore: 'Restore',
  installed: 'Installed',
  notInstalled: 'Not installed',
  loading: 'Loading the patch list…',
  installedStatus: 'Installed "{title}". Restart DSH to apply.',
  restoredStatus: 'Restored "{title}". The official file is back to its original baseline.',
  failed: 'Operation failed: {error}',
} as const

export const zh = {
  title: 'DSH Patch Pack 补丁列表',
  intro: '每个补丁可以独立安装和还原。安装后重启 DSH 生效，还原会把官方文件恢复到原始基线。',
  install: '安装',
  restore: '还原',
  installed: '已安装',
  notInstalled: '未安装',
  loading: '正在读取补丁列表…',
  installedStatus: '已安装「{title}」，重启 DSH 后生效。',
  restoredStatus: '已还原「{title}」，官方文件回到原始基线。',
  failed: '操作失败: {error}',
} as const

export const dictionaries = { en, zh }
