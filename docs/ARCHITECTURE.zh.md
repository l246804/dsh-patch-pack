# DSH Patch Pack 架构规范

<!-- i18n:switcher -->

[English](ARCHITECTURE.md) | 简体中文
<!-- /i18n:switcher -->

本文档定义仓库的目录结构、功能级文件补丁契约、同文件冲突规则、主包控制面和验证方式。新增或修改补丁前先读本文档。术语与决策记录的阅读规则见[领域文档阅读指南](agents/domain.zh.md)。

## 1. 目标与非目标

目标：

- 用官方源码构建的补丁片段，修复 DSH 安装目录里官方包文件的行为。
- 所有补丁都相对同一份官方原文件基线；多个功能改同一文件时能明确合成或判冲突。
- 主包作为普通 DSH 插件提供「安装补丁包」和功能开关，默认全部关闭。
- 每个功能开关都能单独启用、关闭，从原始基线重算出当前文件。

非目标：

- 不替换官方行、不改官方行的 id、name、config 或生命周期。
- 不让补丁包成为 DSH 插件；只有主包是 DSH 插件。
- 不写双份代码（原版 + 补丁分支），不改 DSH 源码仓库。
- 不随 DSH 升级自动重装补丁。

## 2. 术语

| 术语         | 含义                                                                             |
| ------------ | -------------------------------------------------------------------------------- |
| DSH 安装目录 | `$DSH_INSTALL_DIR` 指向的目录，含 `@deepseek-ai/dsh` 包和它自己的 `node_modules` |
| 官方包       | `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/<package>/` 下的一个包               |
| 主包         | `packages/dsh-patch-pack/` 的 DSH 插件，提供插件页安装按钮与功能开关             |
| 补丁包       | `packages/<upstream>/` 下的数据包，是主包的普通 npm dependencies，不是 DSH 插件  |
| 功能         | `PatchFeature`，一个可开关的具名功能，包含若干 `PatchEdit`                       |
| 补丁片段     | `PatchEdit`，对一份原始文件基线的一个字节区间替换                                |
| 原始基线     | 安装前官方文件的字节内容和 sha256，所有补丁片段的 `beforeSha256` 必须一致        |
| 功能状态     | `$DSH_HOME/dsh-patch-pack/state.json` 里的 `enabledFeatures`                     |

## 3. 为什么用功能片段和统一基线

所有 `PatchEdit` 的 `beforeSha256` 必须指向同一份未改的官方原文件。启用任意功能组合时，安装器从原始基线读出字节，按片段区间合成一份输出文件再写回。不能把某个功能的输出当作另一个功能的基线，否则开关组合和先后顺序会决定结果。

重叠的片段不能自动合成。要么把重叠改动合并成一个功能并人工写一份合并后的源码；要么在 `conflictsWith` 里声明互斥。不得用启用顺序或优先级兜底。相同 `sha256` 的同区间片段可以折叠成一条共享片段。

## 4. 目录结构

```text
.
├── .agents/skills/agent-browser/
├── .github/workflows/            # CI and Release workflows
├── README.md
├── AGENTS.md
├── docs/
│   ├── ARCHITECTURE.md
│   ├── RELEASING.md
│   ├── adr/
│   │   ├── 0001-install-file-replacement.md
│   │   └── 0002-feature-edits-and-main-package.md
│   ├── agents/
│   └── i18n/
├── packages/
│   ├── dsh-patch-pack/             # main package: ordinary DSH plugin + Plugins page config panel
│   │   ├── cordis.patch.yml        # inserts only the main package's own row
│   │   ├── package.json
│   │   ├── src/index.ts
│   │   └── src/client/index.tsx
│   └── <upstream>/                 # data package: an ordinary npm dependency of the main package
│       ├── package.json
│       ├── patch.json
│       ├── upstream.json
│       ├── src/
│       └── tests/
├── playground/
│   ├── README.md
│   └── README.zh.md
├── tools/
│   ├── file-patch.ts               # feature switch controller
│   ├── verify-patches.ts           # baseline, range and conflict checks
│   ├── client-bundle.ts
│   ├── doctor.ts
│   ├── i18n.ts
│   ├── playground.ts
│   └── release.ts
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── tsconfig.json
└── vite.config.ts
```

## 5. 功能补丁契约 patch.json

```ts
/** One byte-range edit against an unmodified official file. */
export interface PatchEdit {
  /** Official package name. */
  package: string
  /** Path relative to the official package directory, for example lib/index.js. */
  path: string
  /** SHA-256 of the common baseline file. */
  beforeSha256: string | null
  /** UTF-8 byte offset in the baseline file, inclusive. */
  start: number
  /** UTF-8 byte offset in the baseline file, exclusive. */
  end: number
  /** Built file under packages/<upstream>/ holding the replacement text. */
  artifact: string
  /** SHA-256 of the replacement text. */
  sha256: string
}

/** One named switch and its edits. */
export interface PatchFeature {
  id: string
  title?: string
  conflictsWith?: string[]
  edits: PatchEdit[]
}

/** The feature manifest stored at packages/<upstream>/patch.json. */
export interface PatchManifest {
  dsh: string
  features: PatchFeature[]
}
```

规则：

- 同一 `package` + `path` 的所有 `PatchEdit.beforeSha256` 必须相等，且等于当前安装的原始文件 sha256；`null` 只表示该文件安装前不存在。
- 片段按 `[start, end)` 的字节区间定义，不能越界或倒置。不同区间的片段可以合成为同一份文件。
- 区间重叠时不得自动合成，必须合并成同一个功能，或在 `conflictsWith` 中声明互斥。
- 相同 `sha256` 的同区间片段视为同一条共享片段，可以折叠。
- `sha256` 必须等于 `packages/<upstream>/<artifact>` 的字节哈希；`dsh` 必须是精确版本。
- 一个功能 id 全仓库唯一。

## 6. 同文件多补丁的合成规则

同一文件多个功能的片段由 `composeEdits(base, edits)` 按区间升序合成。区间不重叠时按顺序替换；重叠且结果不同就报冲突，不写文件。`conflictsWith` 声明的互斥组合在启用时拒绝，UI 也禁用该组合。

当前仓库的每个补丁包只有一个功能，`edits` 暂时是整文件区间（`start: 0`, `end: 文件长度`）。新功能必须在同一基线上拆成最小字节区间，不能把整文件覆盖保留到多 feature 场景。

## 7. 主包控制面契约

主包 `@dsh-patch-pack/main` 是唯一的 DSH 插件：`cordis.patch.yml` 只 `insert` 自己的行，不覆盖任何官方行。它的 `dsh.client` 在 `plugins.bundle.config` slot 注册自定义配置面板：

- **安装补丁包** 按钮：对 `patch.json` 的 DSH 版本、原始基线哈希逐文件预检，备份基线，写入 `$DSH_HOME/dsh-patch-pack/state.json`；不改官方文件。
- **功能开关**：列出所有 `PatchFeature` 的 `title`，默认全部关闭。打开调用 `enableFeature(id)`，关闭调用 `disableFeature(id)`；state 只记 `enabledFeatures`。
- 每次开关由安装器从备份的原始基线重算受影响文件后原子写入，转 `restart-required` 和「重启后生效」。Node 的 ESM 模块已缓存，不能热改。
- 补丁包作为主包的普通 npm dependencies；主包用 `createRequire(import.meta.url).resolve(...)` 读 `patch.json`。补丁包不带 `dsh.bundle`，不走 DSH 插件页。
- 安装后所有开关默认关闭。关闭态必须逐字节等于基线，不能有重编后的旁路。

## 8. 安装状态与切换

- `$DSH_HOME/dsh-patch-pack/state.json` 只存 `enabledFeatures: string[]`。
- `$DSH_HOME/dsh-patch-pack/baseline/<package>/<path>` 保存首次改动前的原始字节。
- `enableFeature(id)`：先检查 `conflictsWith`、DSH 版本、全部 `beforeSha256`；从基线 + 当前全部启用功能的 edits 重算目标文件，原子写入。
- `disableFeature(id)`：从 `enabledFeatures` 去掉该 id，从基线 + 剩余功能重算并写回；没有活动功能时写回原始基线。
- 不得每个文件存一个「当前 afterSha256」，它只是某个开关组合的结果，不是状态。

## 9. 构建与验证

- 手写代码、配置、脚本全部 TypeScript，脚本在 `tools/*.ts`，用 `vpx tools/<name>.ts` 运行。
- `vp run -r build` 生成各包 `lib/` 产物；`lib/` 不提交。
- 手动验证在 `playground/README.zh.md` 的 web profile 场地进行，只覆盖 web 页面行为；依赖 Electron 的 Desktop 补丁无法在 playground 验证。
- `vpx tools/verify-patches.ts` 检查：所有 edit 的 `beforeSha256` 一致、`start/end` 不越界、artifact 哈希正确、两两区间冲突是否已 `conflictsWith` 声明、兼容组合能真实 `composeEdits`。
- 行为测试覆盖：启用一个功能、关闭回到基线、哈希不匹配不写、版本不匹配不写、两个功能不同区间可合成、重叠区间被拒绝。
- `vp check`、`vpx tools/i18n.ts verify`、`vp run -r test`、`vp run -r build` 全通过。

## 10. 新增功能流程

1. 找到官方包和原始文件，确认 `beforeSha256`。
2. 在对应 `packages/<upstream>/patch.json` 的 `features` 里新增功能与最小字节区间 edits。
3. 若与其他功能区间重叠，先合并成一个功能，或添加 `conflictsWith`。
4. 跑 `vpx tools/verify-patches.ts` 和全部仓库检查。
5. 在临时拷贝的安装目录验证 enable → 行为 → disable → 原始基线。
6. 更新 README 与文档。

## 11. 验证清单

- `vp check` 通过。
- `vpx tools/i18n.ts verify` 通过。
- `vp run -r test` 通过。
- `vp run -r build` 通过。
- `vpx tools/verify-patches.ts` 无冲突报错。
- `vpx tools/doctor.ts` 报告 DSH 版本与功能列表。
- 临时安装目录 enable/disable 往返与基线一致。
- 不提交 `lib/`、`node_modules/`、本地 profile 或临时文件。

## 12. 参考资料

- Vite+ 文档：<https://viteplus.dev/guide/>
- DSH 插件开发文档：当前 DSH 安装目录下的 `docs/user/develop/basic/` 与 `docs/user/develop/framework/`。
- DSH 安装目录：`$DSH_INSTALL_DIR`，可用 `vpx tools/doctor.ts` 查看。
