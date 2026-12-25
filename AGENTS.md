# AGENTS.md

本仓库是 DeepSeek Harness 内置插件的功能级文件补丁集合。

## 项目文档

- 修改模块边界、目录结构、补丁包契约或构建分发方式前，先读[架构指南](docs/ARCHITECTURE.zh.md)。
- 任务开始时按[领域文档阅读指南](docs/agents/domain.zh.md)查找相关术语与决策；完成前检查是否有新的或变化的设计取舍需要记录为 ADR。
- 文档、插件说明与界面文案遵循[国际化规范](docs/i18n/README.zh.md)。多语言术语以 `docs/i18n/terminology.md` 为准。
- 浏览器手动验证用项目内 `./node_modules/.bin/agent-browser`（不要全局），先读 `.agents/skills/agent-browser/SKILL.md`，场地见 `playground/README.zh.md`（只支持 web profile）。

## 不可协商

- 每个 `packages/<upstream>/` 对应一个官方包的功能补丁，包名为 `@dsh-patch-pack/<upstream>`。
- 每个补丁包的 `patch.json` 用 `features[].edits[]` 的字节区间修改同一份官方原文件基线；同文件所有 edit 的 `beforeSha256` 必须一致。
- 区间重叠必须合并成一个功能或在 `conflictsWith` 声明互斥；不得用启用顺序或优先级兜底；不得把已改文件当新的基线。
- 只有 `packages/dsh-patch-pack/` 主包是 DSH 插件；它只插入自己的行，不覆盖官方行，通过 `plugins.bundle.config` 提供安装按钮和全部默认关闭的功能开关。
- state 只记 `enabledFeatures`；每次开关从原始基线重算目标文件，禁止存 per-file `afterSha256`。
- 手写代码、配置和脚本全部用 TypeScript。脚本放在 `tools/*.ts`，用 `vpx tools/<name>.ts` 运行。
- 修改任一语言版本的文档时，同一次变更内同步其余已配置语言，并运行 `vpx tools/i18n.ts confirm` 更新翻译记录。正文不写死语言集合、数量或语言名称。
- 不提交 `lib/`、`node_modules/`、本地 profile 或临时文件。
- 不冒充官方，不使用 `@deepseek-ai` 名称发布，保留上游 LICENSE 与署名。
- 不写双份代码（原版+补丁分支），不在进程内挂钩模块加载器，不改 DSH 源码目录。
- 安装器只允许改 `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/<package>/` 内 `patch.json` 列出的文件。

## 常用命令

```sh
vp install
vp check
vp fmt
vp run -r test
vp run -r build
vp run verify
vp run doctor
vp run verify:patches
vp run i18n:verify
vp run i18n:sync
vp run i18n:confirm
vp run patch:status
vp run patch:enable -- <feature-id>
vp run patch:disable -- <feature-id>
vp run playground:setup
vp run playground:start -- --port 0
vp run playground:reset
vp run release:check
vp run release:plan
vp run release:pack
```

## 提交前

运行 `vp check`、`vpx tools/i18n.ts verify`、`vpx tools/verify-patches.ts`、`vp run -r test`、`vp run -r build`。新增或修改功能时，在临时目录拷贝的官方包上验证 enable 与 disable 回到基线，并确认哈希不匹配时不会写入。
