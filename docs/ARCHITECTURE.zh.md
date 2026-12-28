# DSH Patch Pack 架构

<!-- i18n:switcher -->

[English](ARCHITECTURE.md) | 简体中文
<!-- /i18n:switcher -->

本文档定义包职责、补丁清单契约、生成的补丁列表，以及安装与还原模型。修改边界或契约前先读本文件。

## 1. 包职责

- 位于仓库根目录的主包 `dsh-patch-pack` 是唯一的 DSH 插件。它的 `cordis.patch.yml` 只插入自己的一行，客户端在 `plugins.bundle.config` 槽位注册配置面板。
- 补丁包 `packages/<name>` 是普通的 npm 包，名为 `@dsh-patch-pack/<name>`。它没有 DSH bundle 声明，携带 `patch.json` 清单（可定义一个或多个功能）和替换产物文件。
- 主包依赖所有补丁包。所有包共用一个版本号并一起发布。

## 2. 术语

| 术语     | 含义                                                           |
| -------- | -------------------------------------------------------------- |
| 补丁     | 插件页补丁列表里的一条具名条目。                               |
| 补丁包   | `packages/<name>` 下通过 `patch.json` 定义一个或多个补丁的包。 |
| 补丁清单 | 补丁包的 `patch.json` 文件。                                   |
| 补丁片段 | 对一份未修改官方文件的字节区间替换。                           |
| 原始基线 | 安装前官方文件的原始字节和 sha256。                            |
| 补丁列表 | 插件页设置渲染的生成元信息。                                   |
| 补丁记录 | `$DSH_HOME/dsh-patch-pack/state.json` 与原始基线备份。         |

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
- 由 `tools/client-bundle.ts` 构建的客户端 bundle 使用确定性的 CSS Modules 类名哈希并去掉与检出路径相关的模块注释，因此在任何检出目录下构建出的 `lib/*.js` 字节 sha256 完全一致。

## 4. 生成的补丁列表

`tools/patch-list.ts` 读取每个 `packages/*/patch.json`，写出 `src/patch-list.generated.ts`。生成的模块导出 `PATCH_LIST`，每个功能一条：id、包名、dsh 版本、标题、描述、目标包、互斥和 edits。主包导入它；运行时不搜索 npm 或发布 tag。

主包的 `build` 脚本在构建包之前运行生成器。生成文件过期时 `vpx tools/patch-list.ts --check` 失败。

## 5. 安装与还原

- `$DSH_HOME/dsh-patch-pack/state.json` 只存 `installedPatches: string[]`。
- `$DSH_HOME/dsh-patch-pack/baseline/<官方包>/<path>` 保存首次修改前抓取的原始字节。
- `installPatch(id)` 检查 DSH 版本、`conflictsWith` 和每个 `beforeSha256`；从原始基线加全部已安装补丁的 edits 重新合成每个受影响文件并原子写入。
- `restorePatch(id)` 从 `installedPatches` 去掉 id，从原始基线加剩余补丁重新合成；没有补丁时写回原始基线。
- 每次切换都从原始基线重算。不要存每文件的 `afterSha256`；它只是某组开关的结果。
- 安装目录默认取 `process.env.DSH_INSTALL_DIR`（可用 `PatchStoreOptions.installDir` 覆盖）。插件页服务端路由显式传入 `dirname(profileContext.installAnchor)`，与 `shell-env` 为 shell 计算 `DSH_INSTALL_DIR` 的规则一致。因此即使宿主进程环境变量里没有 `DSH_INSTALL_DIR`，插件页安装和还原也能正常工作。

## 6. 主包插件页

主包通过 `ctx.connection.fetch.register` 注册三个精确 fetch 路由：`/api/dsh-patch-pack/state`（`methods: ['GET']`）返回补丁列表与安装状态，`/api/dsh-patch-pack/install` 和 `/api/dsh-patch-pack/restore`（`methods: ['GET', 'POST']`）修改一个补丁，使错误方法的请求进入 handler 返回带 `Allow: POST` 的 JSON 405。Connection 统一对 `/api` 执行鉴权和 Host/Origin 校验。不要把这三个路径挂成 `webServer` 的 `resource` 路由：`webServer` 只把 `GET` 和 `HEAD` 交给 `resource` handler，对 `POST` 直接返回空响应体的 405。目标官方包文件先查 `installDir/node_modules/<官方包>`；当 `installDir` 是 `.../node_modules/@deepseek-ai/dsh` 且同级存在该包时，使用同级目录（桌面扁平化布局）。位于 `app.asar` 内的路径会被拒绝并返回 `code: 'asar-read-only'`，`PatchStatus.readOnlyReason` 设为 `'asar'`。客户端面板注册在 `plugins.bundle.config`，只在 `view === 'page'` 时渲染，使用 `@deepseek-ai/dsh-client-ui-primitives` 组件与 `--dsw-*` 令牌列出每个补丁的标题、描述、目标包、安装状态以及 **安装** 或 **还原** 按钮。`src/client/panel-error.ts` 对失败原因分类，把宿主尚未重启而返回的 405 识别为旧进程并提示重启，原始诊断放在可折叠详情里。因为 Node 已缓存旧模块，页面在修改后提示用户重启 DSH。客户端文案通过插槽 `locale` 选项使用 `src/client/locales.ts` 的语言字典，插件标题和描述使用 `locale/<code>.json`。

## 7. 构建与验证

- 所有手写代码、配置和脚本都是 TypeScript。脚本放在 `tools/*.ts`，用 `vpx tools/<name>.ts` 运行。
- `vp run -r build` 构建每个包的 `lib` 输出；`lib/` 不提交。`tools/client-bundle.ts` 让 `lib/client.js` 与检出路径无关，`dsh-exec-host` 的守护进程入口也会去掉相对路径模块头注释。
- `vpx tools/verify-patches.ts` 始终检查产物 `sha256` 和倒置的 `start`/`end` 边界，并检查两两区间重叠与 `conflictsWith`。由于 `lib/` 不提交，`vp run verify` 先运行 `vp run -r build` 再运行 `verify-patches`。只有设置了 `DSH_INSTALL_DIR`、所有清单的 `dsh` 一致且安装的 DSH 版本与之匹配时，才会额外检查原始基线 `beforeSha256`、区间上界，并合成可兼容的配对；否则打印警告并跳过这些基线检查。
- `src/tests/` 中的测试使用合成夹具覆盖安装、还原、基线不匹配、版本不匹配、重叠拒绝、安装目录解析和 HTTP 路由；`tests/` 覆盖生成列表一致性、发布元数据映射和确定性构建辅助函数。各包测试只覆盖本包源码行为与构建产物。
- 提交前完整门禁运行 `vp run verify`。具体顺序见[贡献指南](../CONTRIBUTING.zh.md#验证)。

## 8. 发布模型

`packages/` 下所有包和 workspace 根共用一个 semver 版本号。`vp run release` 调用 bumpp：它更新根 `package.json` 和每个包清单，运行 `execute`（`vp run -r build`，用 `vpx tools/sync-patch-hashes.ts` 刷新 `daemon.js` 等随版本变化的产物 sha256，再运行 `vp run verify`），提交各版本清单、更新后的 `patch.json` 和 `src/patch-list.generated.ts`，创建并推送 `v<version>` tag。推送 `v<version>` tag 会运行 `release.yml`：它验证后用 npm Trusted Publishing（OIDC）把每个包发布到由版本后缀推导的 npm dist-tag（预发版后缀不使用 `latest`），从上一个 tag 的差异推导 release notes，并创建 GitHub Release。官方发布包含修复时，按[贡献指南](../CONTRIBUTING.zh.md#新增或修改补丁)中的删除步骤移除对应补丁包。
