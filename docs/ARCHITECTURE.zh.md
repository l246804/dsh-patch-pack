# DSH Patch Pack 架构

<!-- i18n:switcher -->

[English](ARCHITECTURE.md) | 简体中文
<!-- /i18n:switcher -->

本文档定义包职责、补丁清单契约、生成的补丁列表，以及安装与还原模型。修改边界或契约前先读本文件。

## 1. 包职责

- 主包 `packages/dsh-patch-pack` 是唯一的 DSH 插件。它的 `cordis.patch.yml` 只插入自己的一行，客户端在 `plugins.bundle.config` 槽位注册配置面板。
- 补丁包 `packages/<name>` 是普通的 npm 包，名为 `@dsh-patch-pack/<name>`。它没有 DSH bundle 声明，只携带 `patch.json` 清单和替换文件。
- 主包依赖所有补丁包。所有包共用一个版本号并一起发布。

## 2. 术语

| 术语     | 含义                                                   |
| -------- | ------------------------------------------------------ |
| 补丁     | 插件页补丁列表里的一条具名条目。                       |
| 补丁包   | `packages/<name>` 下携带一个补丁的包。                 |
| 补丁清单 | 补丁包的 `patch.json` 文件。                           |
| 补丁片段 | 对一份未修改官方文件的字节区间替换。                   |
| 原始基线 | 安装前官方文件的原始字节和 sha256。                    |
| 补丁列表 | 插件页设置渲染的生成元信息。                           |
| 补丁记录 | `$DSH_HOME/dsh-patch-pack/state.json` 与原始基线备份。 |

## 3. 补丁清单契约

```ts
/** One byte-range edit against an unmodified official file. */
export interface PatchEdit {
  package: string
  path: string
  beforeSha256: string | null
  start: number
  end: number
  artifact: string
  sha256: string
}

export type LocalizedText = string | { en: string; [locale: string]: string }

export interface PatchFeature {
  id: string
  title: LocalizedText
  description: LocalizedText
  conflictsWith?: string[]
  edits: PatchEdit[]
}

export interface PatchManifest {
  dsh: string
  features: PatchFeature[]
}
```

规则：

- 同一个 `package` 和 `path` 的所有 `PatchEdit.beforeSha256` 必须相等，并匹配当前安装的官方文件 sha256。`null` 表示安装前文件不存在。
- 区间使用 `[start, end)` 的 UTF-8 字节偏移，不得倒置或越界。不相交的片段会合成一个文件。
- 区间重叠的片段不能自动合成。合并成一个功能，或在 `conflictsWith` 声明互斥。
- 区间相同且 `sha256` 相同的片段是共享片段，可以折叠。
- `sha256` 必须等于 `packages/<name>/<artifact>` 的字节哈希；`dsh` 必须是精确版本。

## 4. 生成的补丁列表

`tools/patch-list.ts` 读取每个 `packages/*/patch.json`，写出 `packages/dsh-patch-pack/src/patch-list.generated.ts`。生成的模块导出 `PATCH_LIST`，每个功能一条：id、包名、dsh 版本、标题、描述、目标包、互斥和 edits。主包导入它；运行时不搜索 npm 或发布 tag。

主包的 `build` 脚本在构建包之前运行生成器，根 `build` 脚本也如此。生成文件过期时 `vpx tools/patch-list.ts --check` 失败。

## 5. 安装与还原

- `$DSH_HOME/dsh-patch-pack/state.json` 只存 `installedPatches: string[]`。
- `$DSH_HOME/dsh-patch-pack/baseline/<官方包>/<path>` 保存首次修改前抓取的原始字节。
- `installPatch(id)` 检查 DSH 版本、`conflictsWith` 和每个 `beforeSha256`；从原始基线加全部已安装补丁的 edits 重新合成每个受影响文件并原子写入。
- `restorePatch(id)` 从 `installedPatches` 去掉 id，从原始基线加剩余补丁重新合成；没有补丁时写回原始基线。
- 每次切换都从原始基线重算。不要存每文件的 `afterSha256`；它只是某组开关的结果。

## 6. 主包插件页

主包暴露三个路由：`GET /api/dsh-patch-pack/state` 返回补丁列表与安装状态，`POST /api/dsh-patch-pack/install?id=<id>` 和 `POST /api/dsh-patch-pack/restore?id=<id>` 修改一个补丁。客户端面板列出每个补丁的标题、描述、安装状态，以及 **安装** 或 **还原** 按钮。因为 Node 已缓存旧模块，页面在修改后提示用户重启 DSH。客户端文案使用 `packages/dsh-patch-pack/src/client/locales.ts` 的语言字典，插件标题和描述使用 `packages/dsh-patch-pack/locale/<code>.json`。

## 7. 构建与验证

- 所有手写代码、配置和脚本都是 TypeScript。脚本放在 `tools/*.ts`，用 `vpx tools/<name>.ts` 运行。
- `vp run -r build` 构建每个包的 `lib` 输出；`lib/` 不提交。
- `vpx tools/verify-patches.ts` 检查原始基线哈希、区间边界、产物哈希与两两冲突，并实际合成可兼容的配对。只有安装的 DSH 版本与清单 dsh 一致时才检查原始基线；否则打印警告并跳过该检查。
- 测试覆盖安装、还原、基线不匹配、版本不匹配、重叠拒绝与生成列表的新鲜度。
- `vp check`、`vpx tools/i18n.ts verify`、`vpx tools/patch-list.ts --check`、`vpx tools/verify-patches.ts`、`vp run -r test` 和 `vp run -r build` 全部通过。

## 8. 发布模型

`packages/` 下所有包和 workspace 根共用一个 semver 版本号。`vp run release:version -- <major|minor|patch|x.y.z>` 一次写入根 package.json 和所有包清单，刷新 `pnpm-lock.yaml` 并提交。提交合入 main 后，给合并提交打 `v<version>` tag。`vp run release:verify` 在版本不一致时失败，`RELEASE_PUBLISH=true` 时还要求 `GITHUB_REF` 等于该 tag。预发版按频道映射 npm dist-tag：`alpha` 和 `canary` 用同名 tag，其他预发版用 `next`，稳定版用 `latest`。`release-publish.yml` 是手动 `workflow_dispatch`，从 tag 发布同一批 pack 出的 tarball。官方发布包含修复时，删除对应补丁包并重新生成补丁列表。
