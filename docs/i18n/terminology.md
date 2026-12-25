# 术语表 / Terminology

本文件是文档与插件文案的统一术语来源。表格中的键名列与语言无关，保持稳定；每种语言占一列。新增语言时增加一列，不改已有列的用词。待定术语统一列在文末。

This file is the single source of preferred terms for documentation and plugin copy. The key column is language-neutral and stable. Each language has its own column. Adding a language adds a column without changing existing terms. Unsettled terms stay in the pending list at the end.

| Key                | English                    | 简体中文     | 说明 / Notes                                                                                                                                                         |
| ------------------ | -------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| official-plugin    | official plugin            | 官方插件     | Package under `@deepseek-ai/dsh-*`. / `@deepseek-ai/dsh-*` 包。                                                                                                      |
| dsh-installation   | DSH installation directory | DSH 安装目录 | The directory `$DSH_INSTALL_DIR` points to. / `$DSH_INSTALL_DIR` 指向的目录。                                                                                        |
| official-package   | official package           | 官方包       | One package under `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/`. / `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/` 下的一个包。                                        |
| patch-package      | patch package              | 补丁包       | One file-level patch project under `packages/<upstream>/`. / `packages/<upstream>/` 下的文件级补丁工程。                                                             |
| patch-manifest     | replacement manifest       | 替换清单     | The `patch.json` file of a patch package. / 补丁包的 `patch.json`。                                                                                                  |
| patch-feature      | patch feature              | 功能         | A named switch in `patch.json` that contains PatchEdit items. / `patch.json` 里包含 PatchEdit 的具名开关。                                                           |
| patch-edit         | patch edit                 | 补丁片段     | A byte-range replacement against one original file baseline. / 对一份原始基线的字节区间替换。                                                                        |
| baseline           | baseline                   | 原始基线     | The unmodified official file bytes and sha256 before install. / 安装前未修改的官方文件字节和 sha256。                                                                |
| main-package       | main package               | 主包         | The DSH plugin under `packages/dsh-patch-pack/` that renders the installation controls. / `packages/dsh-patch-pack/` 下渲染安装控件的主包。                          |
| original-hash      | original hash              | 原样哈希     | The sha256 of an official file before install. / 安装前官方文件的 sha256。                                                                                           |
| patch-artifact     | patch artifact             | 补丁产物     | Build output under `packages/<upstream>/lib/`. / `packages/<upstream>/lib/` 下的构建输出。                                                                           |
| install-state      | install state              | 安装状态     | The enabledFeatures and baseline backup record in `$DSH_HOME/dsh-patch-pack/state.json`. / `$DSH_HOME/dsh-patch-pack/state.json` 的 enabledFeatures 与基线备份记录。 |
| variant            | variant                    | 变体         | Alternative optimization inside one patch package. / 同一补丁包内的可选优化实现。                                                                                    |
| upstream-record    | upstream record            | 上游记录     | The `upstream.json` provenance file. / `upstream.json` 溯源文件。                                                                                                    |
| locale             | locale                     | 语言         | A configured document and UI language. / 已配置的文档与界面语言。                                                                                                    |
| locale-catalog     | locale catalog             | 语言清单     | `docs/i18n/languages.json`. / `docs/i18n/languages.json`。                                                                                                           |
| document-set       | document set               | 文档组       | All locale files of one document plus its translation record. / 一篇文档的全部语言文件与翻译记录。                                                                   |
| language-switcher  | language switcher          | 语言切换块   | Generated block after the H1 heading. / H1 标题后生成的切换块。                                                                                                      |
| translation-record | translation record         | 翻译记录     | `<name>.i18n.yaml` consistency record. / `<name>.i18n.yaml` 一致性记录。                                                                                             |
| detail-document    | detail document            | 详情文档     | Plugin page document selected by `meta.detail`. / 由 `meta.detail` 选择的插件详情页文档。                                                                            |
| model-facing       | model-facing               | 面向模型的   | Tool descriptions and prompts consumed by the model. / 模型读取的工具描述与提示词。                                                                                  |

## 待定术语 / Pending terms

暂无。

None.
