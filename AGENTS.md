# AGENTS.md

本仓库是 DeepSeek Harness 内置插件的社区补丁集合。

## 项目文档

- 修改模块边界、目录结构、补丁包契约或构建分发方式前，先读[架构指南](docs/ARCHITECTURE.md)。
- 任务开始时按[领域文档阅读指南](docs/agents/domain.md)查找相关术语与决策；完成前检查是否有新的或变化的设计取舍需要记录为 ADR。

## 不可协商

- 每个 `packages/<upstream>/` 对应一个官方插件，包名为 `@dsh-patch-pack/<upstream>`。
- `cordis.patch.yml` 必须按 `id` 屏蔽被替换的官方行，并插入 `id: patch-<official-row-id>`、`disabled: true` 的补丁行。
- 每个插入行默认关闭。不得插入 `disabled: false` 的行，不得让两个补丁包替换同一个官方行。
- 一个功能有多种优化方案时，放在同一个包内作为 `variant` 变体，不拆出多个竞争包。
- 手写代码、配置和脚本全部用 TypeScript。脚本放在 `tools/*.ts`，用 `vpx tools/<name>.ts` 运行。
- 不提交 `lib/`、`node_modules/`、本地 profile 或临时文件。
- 不冒充官方，不使用 `@deepseek-ai` 名称发布，保留上游 LICENSE 与署名。
- 不写 monkey-patch，不修改 DSH 安装目录。

## 常用命令

```sh
vp install
vp check
vp fmt
vp run -r test
vp run -r build
vp run ready
vpx tools/doctor.ts
```

## 提交前

运行 `vp check`、`vp run -r test`、`vp run -r build`。新增或修改补丁包时，在测试 profile 中验证默认关闭、启用补丁行、切回官方三条路径。
