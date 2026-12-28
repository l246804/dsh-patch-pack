# 术语表 / Terminology

本文件是文档与插件文案的统一术语来源。键名列与语言无关，保持稳定；每种语言占一列。

This file is the single source of preferred terms for documentation and plugin copy. The key column is language-neutral and stable.

| Key                | English                    | 简体中文     | 说明 / Notes                                                                                                                                         |
| ------------------ | -------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| patch              | patch                      | 补丁         | One entry in the plugin page patch list. / 插件页补丁列表里的一条。                                                                                  |
| patch-package      | patch package              | 补丁包       | The package under `packages/<name>` whose `patch.json` defines one or more patches. / `packages/<name>` 下通过 `patch.json` 定义一个或多个补丁的包。 |
| patch-manifest     | patch manifest             | 补丁清单     | The `patch.json` file of a patch package. / 补丁包的 `patch.json`。                                                                                  |
| patch-edit         | patch edit                 | 补丁片段     | A byte-range replacement against an official file baseline. / 对官方文件原始基线的字节区间替换。                                                     |
| patch-list         | patch list                 | 补丁列表     | The generated metadata the plugin page settings renders. / 插件页设置渲染的生成元信息。                                                              |
| patch-record       | patch record               | 补丁记录     | The state and baseline backup under `$DSH_HOME/dsh-patch-pack`. / `$DSH_HOME/dsh-patch-pack` 下的状态与基线备份。                                    |
| baseline           | baseline                   | 原始基线     | The unmodified official file bytes before install. / 安装前未修改的官方文件字节。                                                                    |
| main-package       | main package               | 主包         | The DSH plugin at the repository root. / 仓库根目录的 DSH 插件。                                                                                     |
| official-package   | official package           | 官方包       | One package under `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/`. / `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/` 下的一个包。                        |
| dsh-installation   | DSH installation directory | DSH 安装目录 | The directory `$DSH_INSTALL_DIR` points to. / `$DSH_INSTALL_DIR` 指向的目录。                                                                        |
| locale             | locale                     | 语言         | A configured document and UI language. / 已配置的文档与界面语言。                                                                                    |
| locale-catalog     | locale catalog             | 语言清单     | `docs/i18n/languages.json`. / `docs/i18n/languages.json`。                                                                                           |
| document-set       | document set               | 文档组       | All locale files of one document plus its translation record. / 一篇文档的全部语言文件与翻译记录。                                                   |
| language-switcher  | language switcher          | 语言切换块   | The generated block after the H1 heading. / H1 标题后生成的切换块。                                                                                  |
| translation-record | translation record         | 翻译记录     | The `<name>.i18n.yaml` consistency record. / `<name>.i18n.yaml` 一致性记录。                                                                         |

## 待定术语 / Pending terms

暂无。

None.
