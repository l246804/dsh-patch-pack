# DSH Patch Pack 架构规范

<!-- i18n:switcher -->

[English](ARCHITECTURE.md) | 简体中文
<!-- /i18n:switcher -->

本文档定义仓库的目录结构、补丁包契约、默认关闭语义、变体模型、上游同步方式和验证流程。新增补丁包或修改现有补丁包前先读本文档。术语与决策记录的阅读规则见[领域文档阅读指南](agents/domain.zh.md)。

## 1. 目标与非目标

目标：

- 基于官方 DSH 内置插件的 TypeScript 源码，快速修复社区反馈集中的问题，或补充小范围体验优化。
- 每个补丁包都可以独立安装、独立启停、独立升级。
- 安装补丁包后，补丁默认关闭，不主动启用任何修复。
- 同一功能存在多种优化方案时，可以在一个补丁包内选择，不制造互相冲突的多个包。
- 上游更新后，可以追溯当前补丁基于哪个官方版本，并以较小成本重新同步。

非目标：

- 不替代官方插件，不重写官方插件的完整功能。
- 不向 DSH 安装目录写入文件，不在运行时 monkey-patch 官方模块。
- 不发布到 `@deepseek-ai` 命名空间，不冒充官方发行物。
- 不要求用户安装补丁包时执行构建脚本。
- 首期不做“一键全量包”。一个全量包会在安装时禁用一大批官方行，违背按需启用的目标。

## 2. 为什么使用 monorepo

DSH 的一个 bundle 对应一个可安装的 npm 包。包名、版本、依赖、`engines.dsh`、`dsh.bundle.patch`、`dsh.client` 和资源文件都挂在单个包的 manifest 上。多个官方插件要能分别安装和启停，就必须有多个独立包。

单个包无法同时提供多个 bundle 身份。把所有补丁塞进一个包，只能得到一个 bundle、一套依赖范围和一次全量启用，既不能按需组合，也会让变体和上游版本管理互相牵连。

因此仓库采用 Vite+ 管理的 pnpm monorepo：

| 关注点                              | 由谁负责                                    |
| ----------------------------------- | ------------------------------------------- |
| 每个补丁包的身份、依赖、patch、资源 | `packages/<upstream>/package.json` 与该目录 |
| 共享版本                            | 根 `pnpm-workspace.yaml` 的 catalog         |
| 格式化、lint、类型检查              | 根 `vite.config.ts` 与 `tsconfig.json`      |
| 每个包的打包配置                    | 包内 `vite.config.ts` 的 `pack` 块          |
| 批量任务                            | `vp run -r <task>`                          |
| 一次性脚本                          | `tools/*.ts`，用 `vpx` 运行                 |

工作区只包含 `packages/*` 和将来的 `tools/*` 包，不创建前端应用目录。根 `package.json`、`pnpm-workspace.yaml`、`vite.config.ts` 和 `tsconfig.json` 参考 `vp create vite:monorepo` 模板初始化，移除了模板自带的示例应用与 Cloudflare lint 预设，改用 Vite+ 内置的 lint 与类型检查规则。

## 3. 术语

| 术语     | 含义                                                                               |
| -------- | ---------------------------------------------------------------------------------- |
| 官方插件 | `@deepseek-ai/dsh-*` 包，例如 `@deepseek-ai/dsh-timeline`                          |
| 官方行   | profile 组合树中加载官方插件的条目，例如 `id: timeline-experimental`               |
| 补丁包   | 本仓库 `packages/<upstream>/` 下的一个 bundle，例如 `@dsh-patch-pack/dsh-timeline` |
| 补丁行   | 补丁包插入的组合条目，例如 `id: patch-timeline-experimental`                       |
| 变体     | 同一补丁包内可选的优化实现，由配置字段 `variant` 选择                              |
| 上游记录 | 包内 `upstream.json`，记录同步的官方版本、DSH 版本、替换行与文件哈希               |

## 4. 模块与依赖

仓库当前由根配置文件、`tools/doctor.ts`、`tools/i18n.ts`、`tools/client-bundle.ts`、文档与 `packages/dsh-exec-host/`、`packages/dsh-client-ui-workspace/`、`packages/dsh-client-ui-sidebar-files/` 下的补丁包组成。下表定义各模块的职责边界。

| 模块                                                                               | 负责                                                                                                      | 依赖                                                                                                  | 不负责                              |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------- |
| 根配置（`package.json`、`pnpm-workspace.yaml`、`vite.config.ts`、`tsconfig.json`） | workspace 成员、共享版本 catalog、lint/fmt/任务规则、根 TypeScript 配置                                   | 固定版本 Node.js 24.22.3 与 Vite+ 工具链                                                              | 单个补丁包的实现或构建入口          |
| `packages/<upstream>/` 补丁包                                                      | 一个官方插件的补丁实现、`cordis.patch.yml`、变体、测试、上游记录、locale 资源、图标与详情文档             | DSH 运行时提供的 `@deepseek-ai/*` peer、`@deepseek-ai/schemastery` 等依赖包、根工具链（仅开发与构建） | 其他补丁包的实现、修改 DSH 安装目录 |
| `tools/` 脚本                                                                      | 仓库级检查、维护与构建工具，包含 `doctor.ts`、`i18n.ts` 和 `client-bundle.ts`，计划增加上游同步与契约检查 | 根 manifest、`packages/`、`$DSH_INSTALL_DIR`                                                          | 插件运行时逻辑、共享状态            |
| `docs/`、`AGENTS.md`、`README.md`                                                  | 架构规范、领域阅读指南、国际化规范、协作规则与使用说明                                                    | 无运行时依赖                                                                                          | 作为代码实现的唯一说明来源          |

当前入口有 `vpx tools/doctor.ts` 和 `vpx tools/i18n.ts`，以及由界面补丁包构建配置导入的共享客户端构建适配器 `tools/client-bundle.ts`。前者读取根 `package.json`、`packages/*/package.json` 和 `$DSH_INSTALL_DIR/package.json`，只打印报告。后者检查多语言文档、生成的语言切换块、链接和翻译记录，规则见[国际化规范](i18n/README.zh.md)。`client-bundle.ts` 把 CJS 浏览器 bundle 包装成 `window.__ModuleLoader__.load` 的 DSH Client 模块格式，并把产出的 CSS 移入延迟元数据。补丁包的运行时入口由 DSH loader 根据 `cordis.patch.yml` 加载 `src/index.ts`，构建后指向 `lib/index.js`。

依赖关系：

```mermaid
flowchart TD
  subgraph repo["dsh-patch-pack repository"]
    root["Root configuration<br/>package.json · pnpm-workspace.yaml · vite.config.ts · tsconfig.json"]
    pkg["Patch packages under packages/"]
    tools["tools/*.ts (vpx scripts)"]
    docs["docs/ · AGENTS.md · README.md"]
  end
  dsh["DSH installation<br/>$DSH_INSTALL_DIR"]
  profile["DSH profile<br/>package.json · cordis.patch.yml"]

  root -->|workspace, lint/fmt, pack, test toolchain| pkg
  root -->|TypeScript and task environment| tools
  tools -->|read manifests, versions, official source| dsh
  tools -->|read package state| pkg
  pkg -->|peerDependencies resolved by the runtime| dsh
  pkg -->|bundle patch joins profile composition| profile
  docs -.constraints.-> root
  docs -.constraints.-> pkg
```

数据流有两条。

- 开发期：上游源码从 `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/<package>/` 同步到 `packages/<upstream>/`，经 `vp check`、`vpx tools/i18n.ts verify`、`vp run -r test`、`vp run -r build` 验证并生成 `lib/`。
- 运行期：预构建产物安装到 DSH profile，bundle 的 `cordis.patch.yml` 参与 profile 组合，Plugins 页面控制补丁行与官方行的启用状态。

跨界规则：

- 补丁包之间不直接导入实现。出现第二个消费方后再把共享代码抽成工作区包，并在这里补上依赖边。
- `tools/` 可以读取补丁包文件，补丁包不导入 `tools/`。
- 只有根配置定义共享工具链与版本。包内 `vite.config.ts` 只描述该包的 `pack` 配置。

## 5. 为什么采用“屏蔽官方行 + 插入补丁行”

DSH 的 loader patch 语义有两条硬约束：

1. 按 `id` 覆盖时，`name` 字段只用来校验目标行的插件名，不能用来改名。名字不匹配时该 patch 会被跳过。
2. profile 中的 bundle 先按 `dsh.profile.bundles` 顺序应用，再应用 profile 自己的 `cordis.patch.yml`、home patch 和 `--patch` overlay。后应用的层按行覆盖，`config` 是整体替换，不做深度合并。

因此补丁包不能把官方行的 `name` 改成自己的包名。可行且符合 loader 语义的替换方式是：

- 按官方行 `id` 覆盖，把它禁用。
- 插入补丁自己的行，指向本仓库的包，并默认禁用。

标准补丁模板：

```yaml
# Disable the replaced official row. The name field is an assertion, so an upstream rename does not disable the wrong target.
- id: <official-row-id>
  name: <official-package-name>
  disabled: true

# Insert the patch row, off by default.
- insert:
    - id: patch-<official-row-id>
      name: '@dsh-patch-pack/<upstream-name>'
      disabled: true
```

约束：

- 每个插入行必须显式写 `disabled: true`。不允许省略，不允许写 `false`。
- 每个补丁包最多屏蔽一组互不重叠的官方行。两个补丁包不得替换同一个官方行。
- 覆盖官方行时写 `name` 断言。官方行不存在时 loader 会打印警告并跳过该条覆盖，插入行仍会生效。
- 如果一个官方插件对应多个官方行，在 `upstream.json` 的 `rows` 中逐条列出映射。
- 当一套线协议跨越多个官方包时，一个补丁包可以一起替换这些紧密耦合的官方行，并在 `additionalUpstreams` 中记录每个随包附带的来源包；主 `package` 字段和目录名仍标识补丁包本身。

## 6. 默认关闭语义与操作路径

安装补丁包（bundle 被加入 `dsh.profile.bundles`）后：

| 行     | 状态                            | 结果             |
| ------ | ------------------------------- | ---------------- |
| 官方行 | 被补丁层覆盖为 `disabled: true` | 官方实现不运行   |
| 补丁行 | 插入时 `disabled: true`         | 修复实现也不运行 |

也就是说，安装后该功能默认关闭，不会出现新旧实现同时运行的冲突。启用补丁行后，修复实现开始工作。

操作路径：

- **启用修复版**：在 Plugins 页面打开补丁行，插件管理器会把覆盖写入 profile 的 `cordis.patch.yml`。
- **暂时关闭功能**：关闭补丁行。官方行仍被补丁层屏蔽，功能保持关闭。
- **切回官方版**：关闭补丁包（取消该 bundle 的启用）或卸载补丁包，补丁层消失，官方行恢复原始状态；也可以在 Plugins 页面单独把官方行打开，profile 层会覆盖补丁层的禁用。
- **直接使用官方版**：不要在补丁行开启的状态下再打开官方行，否则两个实现会同时注册服务和工具。

配置迁移：

- 补丁行有新的 `id`，官方行的 `config` 不会自动迁移。
- 需要保留原配置时，把 profile `cordis.patch.yml` 中针对官方行的配置块复制到 `id: patch-<official-row-id>` 下。
- 覆盖会整体替换 `config`，复制时写全该行需要的全部字段。
- 补丁包的 `Config` 必须保留官方插件原有的配置字段与默认值，只新增变体选择等补丁自有字段。

## 7. 目录结构

```text
.
├── README.md
├── AGENTS.md
├── docs/
│   ├── ARCHITECTURE.md            # Architecture guide and project contract
│   ├── agents/
│   │   └── domain.md              # Domain reading guide
│   └── i18n/
│       ├── README.md              # Internationalization rules
│       ├── languages.json         # Locale catalog
│       └── terminology.md         # Preferred terms
├── packages/
│   └── <upstream>/
│       ├── package.json          # Package identity, dsh.bundle / dsh.client, dependencies, build scripts
│       ├── cordis.patch.yml      # Disable official rows and insert default-off patch rows
│       ├── vite.config.ts        # vp pack configuration for this package
│       ├── tsconfig.json         # Optional; extends the root config when lib/jsx settings differ
│       ├── upstream.json         # Upstream version, DSH version, row mapping, file hashes
│       ├── README.md             # Source issue, variants, config examples, known limits
│       ├── LICENSE               # Upstream license copy and attribution
│       ├── icon.svg              # Plugin icon
│       ├── locale/               # Display metadata for each configured locale
│       ├── docs/
│       │   └── DETAIL.md         # Optional; plugin detail document
│       └── src/
│           ├── index.ts          # Cordis plugin entry
│           ├── config.ts         # Config schema and types
│           ├── variants/         # Alternative optimization implementations
│           └── client/           # Browser-side code for UI plugins only
├── tools/
│   ├── client-bundle.ts          # Shared DSH Client module build adapter
│   ├── doctor.ts                 # Script run with vpx
│   └── i18n.ts                   # Documentation localization and switcher tool
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── tsconfig.json
└── vite.config.ts
```

文档的非默认语言版本以 `<name>.<code>.md` 与默认文件放在同一目录，并带有 `<name>.i18n.yaml` 翻译记录。构建产物 `lib/` 不提交到 git，由 `vp run -r build` 生成。发布时通过 `files` 白名单带入。

## 8. 补丁包契约

### 8.1 命名

- 包名：`@dsh-patch-pack/<upstream>`，其中 `<upstream>` 是官方包名去掉 `@deepseek-ai/` 前缀，例如 `@deepseek-ai/dsh-timeline` 对应 `@dsh-patch-pack/dsh-timeline`。
- 目录：`packages/<upstream>/`。
- 补丁行 id：`patch-<official-row-id>`，例如官方行 `timeline-experimental` 对应 `patch-timeline-experimental`。
- 变体配置字段：默认叫 `variant`。如果上游 `Config` 已经占用该名字，改用 `patchVariant` 并在包 README 说明。

### 8.2 manifest

`package.json` 至少包含：

```json
{
  "name": "@dsh-patch-pack/dsh-timeline",
  "version": "0.1.0",
  "description": "Community patch for @deepseek-ai/dsh-timeline",
  "type": "module",
  "main": "lib/index.js",
  "types": "lib/index.d.ts",
  "exports": {
    ".": {
      "types": "./lib/index.d.ts",
      "default": "./lib/index.js"
    },
    "./cordis.patch.yml": "./cordis.patch.yml",
    "./locale/*.json": "./locale/*.json",
    "./icon": "./icon.svg",
    "./package.json": "./package.json"
  },
  "icon": "./icon.svg",
  "dsh": {
    "bundle": {
      "patch": "./cordis.patch.yml"
    }
  },
  "engines": {
    "dsh": "0.4.0-alpha.1"
  },
  "peerDependencies": {
    "@deepseek-ai/cordis": "~4.2.2-alpha.3",
    "@deepseek-ai/dsh-tools": "0.4.0-alpha.1"
  },
  "devDependencies": {
    "@deepseek-ai/cordis": "~4.2.2-alpha.3",
    "@deepseek-ai/dsh-tools": "0.4.0-alpha.1"
  },
  "files": ["lib", "src", "cordis.patch.yml", "locale", "docs", "icon.svg", "upstream.json", "README*.md", "LICENSE"]
}
```

补充规则：

- `engines.dsh` 写当前同步并验证过的 DSH 版本或窄范围。DSH 会拒绝加载不满足该范围的 bundle。
- 与宿主共享实例的 `@deepseek-ai/*` 包同时写进 `peerDependencies` 和 `devDependencies`，版本与上游包保持一致。只声明上游包真正导入的包，不要把被替换的官方包本身写成 peer。独立版本的三方依赖和不需要共享实例的 DSH 工具包放在 `dependencies`。
- 界面插件额外声明 `dsh.client`（`platform: "web"`、`inject`、`external` 等）并导出 `./client`。`dsh.client.inject` 沿用上游包的值。
- 为 `docs/i18n/languages.json` 中的每种语言提供 `locale/<code>.json` 显示元数据，包含 `meta.title`、`meta.description`，可选 `meta.detail` 指向该语言的详情文档。标题和描述要说明这是社区补丁，不是官方版本。元数据、README 各语言版本和工具说明遵循[国际化规范](i18n/README.zh.md)。
- 导出 `./locale/*.json`、`./icon` 和 `./package.json`，让 Plugin Manager 在不激活插件时也能读取标题、描述和图标。
- 保留上游 `LICENSE`，在包 README 中写明上游包名、同步版本与修改摘要。

### 8.3 `upstream.json`

每个补丁包必须包含上游记录，字段形状如下：

```ts
/** One replaced official row. */
export interface UpstreamRow {
  /** Official row id, for example timeline-experimental. */
  id: string
  /** Package name referenced by the official row, for example @deepseek-ai/dsh-timeline. */
  name: string
  /** Subpath export of the official row, when present. */
  subpath?: string
}

/** One additional official package whose source is bundled into the patch package. */
export interface UpstreamComponent {
  /** Official package name. */
  package: string
  /** Official package version at synchronization time. */
  version: string
  /** Upstream license identifier. */
  license: string
  /** Local package directory holding copies of the component's source. */
  localRoot: string
  /** Map from upstream source-relative paths to sha256 digests. */
  files: Record<string, string>
}

/** Upstream source record of a patch package. */
export interface UpstreamRecord {
  /** Official package name. */
  package: string
  /** Official package version at synchronization time. */
  version: string
  /** DSH version at synchronization time. */
  dsh: string
  /** Upstream license identifier. */
  license: string
  /** Replaced official rows. */
  rows: UpstreamRow[]
  /** Synchronization time as an ISO 8601 date. */
  syncedAt: string
  /** Map from upstream source-relative paths to sha256 digests, used to detect upstream changes. */
  files: Record<string, string>
  /** Additional upstream packages bundled into this patch package. */
  additionalUpstreams?: UpstreamComponent[]
}
```

`upstream.json` 是同步工具的输入，也是排查“这个补丁到底基于哪个官方版本”的唯一依据。

### 8.4 多语言资源

- 包 README 遵循[国际化规范](i18n/README.zh.md)中的多语言文档规则。默认文件为 `README.md`，其他语言增加 `.<code>` 后缀，每个语言版本组带有 `README.i18n.yaml` 记录。
- 为语言清单中的每种语言提供 `locale/<code>.json`。每个文件包含 `meta.title`、`meta.description`，使用详情页时还包含 `meta.detail`，指向该语言的 `docs/DETAIL` 文档。
- 详情文档由当前界面语言通过 `meta.detail` 选择。详情文档不加文内语言切换块，但每种语言的文件都必须存在，保持相同结构，内容保持一致。
- 客户端界面文案使用 DSH 客户端语言服务。面向用户的文案放在语言资源或本地化文档中，不写死在组件里。
- 面向模型的工具名称、工具描述、参数描述和提示词属于模型接口。保持模型接口使用的单一源语言版本，不要复制到各语言的 `locale/*.json`；在本地化插件文档中说明它们。
- 把每种语言的 README、详情文档和图片都列入包 `files` 白名单，并在语言清单中的每种界面语言下验证显示效果。

## 9. 变体设计

同一功能有多种优化方式时，变体放在单个补丁包内，通过配置选择。不拆成多个包，也不在包外维护“变体全家桶”。

原因：

- 变体共享同一个官方行映射，不需要多个包争抢同一个官方行。
- 变体共享依赖、资源、测试夹具和构建产物，升级上游时只同步一次。
- 同一时间只会有一个变体生效，配置模型可以表达互斥关系。

推荐结构：

```ts
// src/variants/index.ts
import { fastVariant } from './fast.ts'
import { safeVariant } from './safe.ts'

export const variants = {
  safe: safeVariant,
  fast: fastVariant,
} as const

export type VariantId = keyof typeof variants
```

```ts
// src/config.ts
import Schema from '@deepseek-ai/schemastery'
import { variants, type VariantId } from './variants/index.ts'

const variantIds = Object.keys(variants) as VariantId[]

export const Config = Schema.object({
  // Keep upstream fields unchanged.
  variant: Schema.union(variantIds).default('safe'),
})
```

规则：

- 变体只替换决策点。插件接线、状态管理、事件注册和 UI 结构保持一份，不复制整个 `apply`。
- `variants` 注册表是变体 id 的唯一来源。Config schema、类型和文档都从它派生，不手写第二份列表。
- 每个变体必须有行为测试，测试通过插件对外可观察的结果验证，不依赖内部函数名。
- 默认变体必须是最接近上游原始行为、风险最低的那个。
- 只有上游大版本不同、官方行映射不同，或两个方案必须同时启用时才拆包。普通优化差异不构成拆包理由。
- 如果某个变体需要独占配置字段，把配置设计成判别联合，由 `variant` 决定其余字段，不合法的组合在 schema 或入口处拒绝。

## 10. 上游同步与改动纪律

### 10.1 来源

官方包的 `src/`、`locale/`、`docs/`、`icon.svg` 和 `cordis.patch.yml` 都在 DSH 安装目录的 `node_modules/@deepseek-ai/<package>/` 下。同步时以 `$DSH_INSTALL_DIR` 指向的正在运行的 DSH 安装为准，不用记忆中的接口或无关 checkout。

当前作者环境对齐 DSH `0.4.0-alpha.1`，对应 `@deepseek-ai/dsh` 安装目录。具体路径可通过 `vpx tools/doctor.ts` 查看。

### 10.2 改动纪律

- 尽量保持上游文件结构、文件名和导出名。补丁改动集中在小范围 hunk，方便上游升级时比对。
- 新增逻辑放在明确命名的补丁模块中（例如 `src/variants/`、`src/patch/`），上游原文件只做必要的接线和最小修改。
- 每次修改上游源文件后，在包 README 的“与上游的差异”一节写清行为变化和对应社区问题链接。
- 不做无关重构、不升级上游依赖、不改代码风格。上游同步工具应当能直接看出本地差异。
- 同步到新上游版本时，更新 `upstream.json`、`engines.dsh`、`@deepseek-ai/*` peer/dev 版本和上游 `LICENSE`，重新运行测试。

### 10.3 同步工具

计划在 `tools/` 下提供 `sync-upstream.ts`，通过 `vpx tools/sync-upstream.ts --package <name>` 调用：

1. 从 `$DSH_INSTALL_DIR` 找到官方包并读取版本。
2. 计算上游文件哈希，与 `upstream.json` 比较，列出新增、删除、修改的文件。
3. 把新版本上游文件输出到临时目录，与当前补丁包做 diff，提示需要重新应用的本地修改。
4. 更新 `upstream.json` 前等待人工确认；不自动覆盖本地补丁。

工具落地前，按第 10.1 与 10.2 节手工同步，并用 `diff -ru` 记录差异。

## 11. TypeScript 与脚本规范

- 手写源码、配置文件、脚本全部使用 TypeScript。仓库不提交手写 `.js`、`.mjs`、`.cjs` 源文件。
- 相对导入带 `.ts` 扩展名。根 `tsconfig.json` 已开启 `allowImportingTsExtensions`、`module: nodenext`、`strict`。
- 包需要不同 `lib`、`jsx` 或 `types` 时，在包内放 `tsconfig.json` 并 `extends` 根配置，不改根配置去迁就单个包。
- 外部输入（配置、环境变量、文件内容、RPC 数据）在边界处解析为类型化模型。不要用 `as any` 绕过校验。
- 插件配置使用 `@deepseek-ai/schemastery` 声明 schema，并从 schema 派生或对齐类型；不要手写一套平行校验。
- 使用判别联合、注册表或映射表达互斥状态和变体，避免用多个布尔值保持同步。
- 脚本放在 `tools/*.ts`，通过 `vpx tools/<name>.ts` 运行。需要频繁调用的脚本在根 `vite.config.ts` 的 `run.tasks` 里注册，并设置 `cache: false`，让脚本能读取 `DSH_*` 环境变量。
- 需要 Node API 类型时，在根 `package.json` 的 `devDependencies` 里声明 `@types/node`，版本走 catalog。
- 在根 `package.json` 中用 `devEngines.runtime` 固定 Node.js 运行时基线，对齐 DSH 的 Node 24 基线（`^24.22.3`，这里固定为 `24.22.3`）。不要添加根 `engines.node` 字段。在 `pnpm-workspace.yaml` 中保留 `runtimeOnFail: ignore` 和 `pmOnFail: ignore`，避免 pnpm 再管理一套运行时。
- 当同步的 DSH 依赖落在 pnpm 默认的 24 小时 `minimumReleaseAge` 窗口内时，只在 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 中豁免这些包的精确版本，不要豁免某个包的全部版本。
- 使用 `vp check` 作为格式化、lint 和类型检查的统一入口；规则写在根 `vite.config.ts`。
- 文档与插件文案遵循[国际化规范](i18n/README.zh.md)。不要在手写正文里写死语言集合、数量或语言名称；使用生成的语言切换块与语言元数据。

## 12. 构建、测试与分发

### 12.1 构建

每个补丁包在自己的 `vite.config.ts` 中配置 `pack`：

```ts
import { defineConfig } from 'vite-plus'

export default defineConfig({
  pack: {
    entry: ['src/index.ts'],
    format: ['esm'],
    outDir: 'lib',
    dts: true,
    sourcemap: true,
    fixedExtension: false,
  },
})
```

- `vp run -r build` 调用每个包的 `build` 脚本（`vp pack`），产物在 `lib/`。
- Host 入口保持 ESM，`@deepseek-ai/*` 依赖外部化，由 DSH 运行时提供共享实例。
- `lib/` 不提交。发布前构建，npm publish 或 `pnpm pack` 产物中带上 `lib/`。
- 客户端界面插件需要额外产出 DSH Client 模块格式的 `lib/client.js`，顶层是 `window.__ModuleLoader__.load({ id, factory, ... })` 形式，基线浏览器模块通过 `require` 调用保持外部化，React 和宿主客户端模块不打包进产物。`tools/client-bundle.ts` 提供界面补丁包配置使用的共享 `dshClientBundle()` 适配器，它包装 CJS bundle、把编译后的 CSS 注入 `meta()`，并不在 `lib/` 留下单独的样式文件。

### 12.2 测试

- 测试框架使用 Vite+ 内置的 Vitest：`vp test`。
- 每个包的 `test` 脚本写 `vp test run`，根目录用 `vp run -r test` 批量执行。
- 优先复用官方测试工具包（例如各包的 `*-testkit`）来构造 Agent、Session 或工具执行环境。
- 测试验证行为：启用补丁后用户可观察到的工具结果、事件顺序、界面输出或配置校验结果。不要只断言内部函数被调用。
- 每个变体至少覆盖一条代表路径；补丁默认关闭和官方行屏蔽属于契约，由包契约检查脚本和手动安装验证共同保证。

### 12.3 分发

- **本地联调**：`vp run -r build` 后，通过 Plugins 页面的 Add plugin 添加 `packages/<name>` 目录，或运行 `dsh plugin --profile <test> add ./packages/<name>`。
- **npm 分发**：发布构建后的包，用户直接安装 `@dsh-patch-pack/<name>`。
- **tarball 分发**：`pnpm pack` 后在 Plugins 页面添加 tarball。
- 不把 Git 源码安装作为默认分发方式。DSH 文档指出 Git 安装拿到的是源码，TypeScript 包需要 `prepare` 脚本且需要用户允许构建脚本。除非补丁包提交预构建产物或提供自包含的 `prepare`，否则不要引导用户用 Git 安装。

## 13. 新增补丁包的流程

1. 选定问题：社区反馈集中、可复现、修复范围可控、能通过开关回退。
2. 找到官方包和官方行：读取 `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/<package>/` 的 `package.json`、`src/`、`cordis.patch.yml`，并确认替换行的 `id` 与 `name`。
3. 创建 `packages/<upstream>/`，复制上游源码、资源、LICENSE，写 `upstream.json`。
4. 改写 `package.json`：本仓库包名、`engines.dsh`、`dsh.bundle.patch`、peer/dev 依赖、`files`、`locale` 文件与图标导出。
5. 写 `cordis.patch.yml`：屏蔽官方行，插入 `disabled: true` 的补丁行。
6. 实现修复。若存在多种优化方案，建立 `variants` 注册表并在 `Config` 中增加变体字段。
7. 写测试和每种语言的包 README（来源问题、变体、配置示例、与上游差异、已知限制），并为语言清单中的每种语言提供元数据。
8. 运行 `vp check`、`vpx tools/i18n.ts verify`、`vp run -r test`、`vp run -r build`。
9. 在测试 profile 中安装并验证：
   - 安装后补丁行默认关闭，官方行被补丁层屏蔽。
   - 启用补丁行后修复行为生效。
   - 关闭补丁包或卸载后官方行恢复。
   - 配置、图标、标题和详情页在语言清单中的每种语言下显示正确。
10. 提交时保持小步、单一目的，补丁包与工具改动分开提交。

## 14. 验证清单

提交前至少完成：

- `vp check` 通过。
- `vpx tools/i18n.ts verify` 通过，语言清单中的每种语言都有完整的多语言文档与翻译记录。
- `vp run -r test` 通过。
- `vp run -r build` 通过，`lib/` 产物齐全。
- `vpx tools/doctor.ts` 能识别当前 DSH 版本与补丁包列表。
- 新补丁包在测试 profile 中实际安装并验证默认关闭、启用、回退三条路径。
- 没有提交 `lib/`、`node_modules/`、本地 profile 或临时文件。

## 15. 待落地事项

- `tools/sync-upstream.ts`：上游同步与差异报告。
- `tools/verify-packages.ts`：检查包命名、`upstream.json`、默认关闭行、重复替换和 locale 资源完整性。
- npm scope、发布流程与 GitHub Release 产物。
- 首批按社区热度选取的补丁包。

## 16. 参考资料

- Vite+ 文档：<https://viteplus.dev/guide/>
- Vite+ monorepo 指南：<https://viteplus.dev/guide/monorepo>
- DSH 插件开发文档：当前 DSH 安装目录下的 `docs/user/develop/basic/` 与 `docs/user/develop/framework/`。
- DSH bundle patch 语义：当前 DSH 安装目录下 `@deepseek-ai/cordis-plugin-include` 与 `@deepseek-ai/dsh-app-boot` 的源码和文档。
