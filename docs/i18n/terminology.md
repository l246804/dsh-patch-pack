# 术语表 / Terminology

本文件是文档与插件文案的统一术语来源。键名列与语言无关，保持稳定；每种语言占一列。

This file is the single source of preferred terms for documentation and plugin copy. The key column is language-neutral and stable.

| Key                | English                    | 简体中文       | 说明 / Notes                                                                                                                                                                                                   |
| ------------------ | -------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| patch              | patch                      | 补丁           | One feature improvement provided by a replacement bundle. / 替换插件包提供的一项功能改进。                                                                                                                     |
| patch-package      | patch package              | 补丁包         | A standalone DSH Bundle plugin package under `packages/<name>` that provides the replacement for one feature. / `packages/<name>` 下提供某项功能替换的独立 DSH Bundle 插件包。                                 |
| replacement-bundle | replacement bundle         | 替换插件包     | A standalone DSH bundle package under `packages/<name>` that disables an official Loader row and inserts its own row. / `packages/<name>` 下通过禁用官方 Loader 行并插入本包行来接管功能的独立 DSH Bundle 包。 |
| row-override       | row override               | 行覆盖         | Disabling an official Loader entry by id and inserting a replacement entry in a bundle `cordis.patch.yml`. / 在 bundle 的 `cordis.patch.yml` 中按 id 禁用官方 Loader 行并插入替换行的做法。                    |
| bundle-patch       | bundle patch               | 组合包补丁清单 | The `cordis.patch.yml` file a DSH bundle declares through `dsh.bundle.patch` to adjust Loader entries. / DSH bundle 通过 `dsh.bundle.patch` 声明、用于调整 Loader 行的 `cordis.patch.yml` 文件。               |
| plugin-list        | plugin list                | 插件列表       | The panel on the main bundle's detail page that manages replacement bundles through `pluginManager`. / 主包详情页中通过 `pluginManager` 管理替换插件包的面板。                                                 |
| main-package       | main package               | 主包           | The DSH bundle package at the repository root. / 仓库根目录的 DSH bundle 包。                                                                                                                                  |
| official-package   | official package           | 官方包         | An official `@deepseek-ai/*` package. A replaced Loader row does not mean its files on disk are changed. / 官方 `@deepseek-ai/*` 包。Loader 行被替换不代表磁盘文件被改。                                       |
| dsh-installation   | DSH installation directory | DSH 安装目录   | The directory `$DSH_INSTALL_DIR` points to. / `$DSH_INSTALL_DIR` 指向的目录。                                                                                                                                  |
| locale             | locale                     | 语言           | A configured document and UI language. / 已配置的文档与界面语言。                                                                                                                                              |
| locale-catalog     | locale catalog             | 语言清单       | `docs/i18n/languages.json`. / `docs/i18n/languages.json`。                                                                                                                                                     |
| document-set       | document set               | 文档组         | All locale files of one document plus its translation record. / 一篇文档的全部语言文件与翻译记录。                                                                                                             |
| language-switcher  | language switcher          | 语言切换块     | The generated block after the H1 heading. / H1 标题后生成的切换块。                                                                                                                                            |
| translation-record | translation record         | 翻译记录       | The `<name>.i18n.yaml` consistency record. / `<name>.i18n.yaml` 一致性记录。                                                                                                                                   |

## 待定术语 / Pending terms

暂无。

None.
