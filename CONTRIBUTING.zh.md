# 贡献指南

<!-- i18n:switcher -->

[English](CONTRIBUTING.md) | 简体中文
<!-- /i18n:switcher -->

本指南说明 `dsh-patch-pack` 的开发流程。修改补丁契约或包布局前，先读[架构参考](docs/ARCHITECTURE.zh.md)。文档改动遵循[国际化指南](docs/i18n/README.zh.md)。

## 仓库布局

```text
.
├── packages/
│   ├── dsh-patch-pack/       # main package: the DSH plugin and plugin page settings
│   └── <name>/               # patch package: patch.json and replacement files
├── tools/
│   ├── patch-list.ts         # generate the patch list metadata
│   ├── patch.ts              # install and restore from the command line
│   ├── verify-patches.ts     # baseline, range and conflict checks
│   ├── client-bundle.ts      # shared DSH client bundle build adapter
│   ├── release.ts            # release checks and packing
│   ├── release-meta.ts       # release metadata from the version tag
│   ├── release-notes.ts      # release notes from the tag diff
│   ├── doctor.ts             # local environment report
│   └── i18n.ts               # document locale checks
├── docs/
├── bump.config.ts           # bumpp version bump configuration
├── CONTRIBUTING.md
├── README.md
└── ...
```

## 环境准备

需要 Node.js 24.22.3 和全局 `vp` 命令（Vite+ CLI）。根 `package.json` 通过 `devEngines.runtime` 固定运行时，`vp` 会自动选择它。

| 命令                                 | 用途                                  |
| ------------------------------------ | ------------------------------------- |
| `vp install`                         | 安装工作区依赖                        |
| `vp check`                           | 检查格式、lint 与类型                 |
| `vp fmt`                             | 格式化工作区                          |
| `vp run -r test`                     | 运行所有包测试                        |
| `vp run -r build`                    | 生成补丁列表并构建所有包              |
| `vp run verify`                      | 运行全部检查、测试与构建              |
| `vp run patch:list`                  | 重新生成补丁列表元信息                |
| `vp run patch:status`                | 查看补丁列表与安装状态                |
| `vp run patch:install -- <patch-id>` | 安装一个补丁                          |
| `vp run patch:restore -- <patch-id>` | 还原一个补丁                          |
| `vp run verify:patches`              | 检查基线、区间与冲突                  |
| `vp run i18n:verify`                 | 校验多语言文档与翻译记录              |
| `vp run i18n:sync`                   | 刷新语言切换块                        |
| `vp run i18n:confirm`                | 更新翻译记录                          |
| `vp run release`                     | bumpp 升级根版本并同步子包版本        |
| `vp run release:check`               | 检查可发布包元数据                    |
| `vp run release:plan`                | 打印待发布包列表                      |
| `vp run release:pack`                | 构建并打包 tarball 到 `dist/release/` |
| `vp run doctor`                      | 打印本地工具链与 DSH 环境             |

## 定位原因

从 DSH 安装目录里的官方包源码入手。读取问题现象附近的模块与调用路径，找到产生错误结果的分支，并把原因写进补丁 README。根因定位是代码阅读任务：不需要启动完整 `dsh web`，也不需要安装 Electron 桌面端。

## 新增或修改补丁

1. 在 `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/` 下找到官方包与文件，并记录原始字节。
2. 在对应的 `packages/<name>/patch.json` 里增加功能及其 `PatchEdit` 条目。
3. 如果区间与其他功能重叠，合并成一个功能，或用 `conflictsWith` 声明互斥。
4. 运行 `vpx tools/patch-list.ts` 重新生成 `packages/dsh-patch-pack/src/patch-list.generated.ts`。
5. 运行 `vpx tools/verify-patches.ts`，再运行 `vp run verify`。
6. 把官方文件复制到临时安装目录，确认安装与还原能回到原始基线。

删除补丁时，删除 `packages/` 下的对应目录，从 `packages/dsh-patch-pack/package.json` 去掉该依赖，并运行 `vpx tools/patch-list.ts`。

## 验证

提交前运行仓库检查：

- `vp check`
- `vpx tools/i18n.ts verify`
- `vpx tools/patch-list.ts --check`
- `vpx tools/verify-patches.ts`
- `vp run -r build`
- `vp run -r test`

补丁存储测试覆盖安装、还原、基线不匹配和版本不匹配。补丁列表测试证明生成的元信息与补丁清单一致。

## 发布

`@dsh-patch-pack` 下的所有包共用一个版本号，一起发布。见[发布指南](docs/RELEASING.zh.md)。
