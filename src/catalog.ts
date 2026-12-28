import manifest from '../package.json' with { type: 'json' }

export const BUNDLE_VERSION: string = manifest.version

export interface LocalizedText {
  en: string
  zh: string
}

export interface CatalogEntry {
  packageName: string
  title: LocalizedText
  description: LocalizedText
}

export const BUNDLE_PACKAGE = 'dsh-patch-pack'

export const CATALOG: readonly CatalogEntry[] = [
  {
    packageName: '@dsh-patch-pack/dsh-client-ui-sidebar-files',
    title: { en: 'Files page search, tab, and scroll', zh: '文件页搜索栏、标签与滚动' },
    description: {
      en: 'Shows the files page search bar by default, replaces the page tab when a file opens, and centers the current file row in the tree.',
      zh: '文件页默认显示搜索栏，打开文件时替换页面标签，并让当前文件行在文件树中居中。',
    },
  },
  {
    packageName: '@dsh-patch-pack/dsh-client-ui-workspace',
    title: { en: 'Workspace menu Move to top', zh: '工作区菜单移至顶部' },
    description: {
      en: 'Adds a Move to top action to the Workspace menu so bottom workspaces can jump to the top without dragging.',
      zh: '为工作区菜单增加移至顶部操作，无需长距离拖拽即可把底部工作区移到顶部。',
    },
  },
  {
    packageName: '@dsh-patch-pack/dsh-exec-host',
    title: { en: 'Execution host SSH compatibility', zh: '执行主机 SSH 兼容性' },
    description: {
      en: 'Replaces V8 wire serialization on execution hosts with a portable binary codec to fix deserialization errors between Desktop Electron and remote daemons.',
      zh: '用可移植二进制编解码替换执行主机上的 V8 线协议序列化，修复桌面 Electron 连接远端执行主机的反序列化错误。',
    },
  },
]
