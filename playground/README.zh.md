# Playground

这个目录是在 `web` profile 上手动验证补丁的场地。它不是发布物，不进入构建。

## 范围

playground 只支持 web profile。它启动 `dsh --profile <playground>` 的 Web 界面，用项目内的 `./node_modules/.bin/agent-browser` 操作页面。

依赖 Electron 的 desktop 专用补丁在 playground 不能验证：playground 没有 Electron 运行时，也不启动 Desktop 宿主。这类补丁只能在真实 Desktop 安装上人工确认，并在补丁 README 的验证一节写明。

## 使用

1. 构建：`vp run -r build`。
2. 初始化隔离的 DSH_HOME 并安装主包：`DSH_HOME=$PWD/playground/.home vpx tools/playground.ts setup`。
3. 启动：`DSH_HOME=$PWD/playground/.home vpx tools/playground.ts start --port 0`。终端会打印带 token 的 URL。
4. 用项目内 `./node_modules/.bin/agent-browser` 打开这个 URL：先读项目技能 `.agents/skills/agent-browser/SKILL.md` 的说明并执行 `./node_modules/.bin/agent-browser skills get core`，再 `./node_modules/.bin/agent-browser open <url>`、`./node_modules/.bin/agent-browser snapshot -i`。
5. 在插件页找到 `dsh-patch-pack` 的配置：点击「安装补丁包」，再打开要验证的功能开关，按提示重启 DSH。
6. 观察对应页面行为，记录结果；关闭开关确认回到原行为。
7. 清理：`DSH_HOME=$PWD/playground/.home vpx tools/playground.ts reset`。

## 手动检查单

| 功能 id                       | web 验证点                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `dsh-client-ui-chat`          | 助手消息行首是 Markdown 文件链接时，从链接文字开始选整行，出现「引用文本」操作 |
| `dsh-client-ui-sidebar-files` | 文件页默认显示搜索栏；从文件页打开文件替换文件页标签；当前文件行滚动到树中部   |
| `dsh-client-ui-workspace`     | 工作区行菜单出现「移至顶部」                                                   |
| `dsh-exec-host`               | 依赖 Electron V8 与远端 V8 的差异，playground 不覆盖，需 Desktop 真机验证      |
