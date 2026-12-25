# Playground

This directory is the place for manual verification of patches on the `web` profile. It is not a release artifact and does not enter the build.

## Scope

The playground supports only the web profile. It starts the Web UI of `dsh --profile <playground>` and drives the page with the project-local `./node_modules/.bin/agent-browser`.

Desktop-only patches that depend on Electron cannot be verified in the playground: there is no Electron runtime and no Desktop host is started. Verify those on a real Desktop installation by hand, and say so in the patch README verification section.

## Use

1. Build: `vp run -r build`.
2. Initialize an isolated DSH_HOME and install the main package: `DSH_HOME=$PWD/playground/.home vpx tools/playground.ts setup`.
3. Start: `DSH_HOME=$PWD/playground/.home vpx tools/playground.ts start --port 0`. The terminal prints a URL with a token.
4. Open that URL with the project-local `./node_modules/.bin/agent-browser`: read `.agents/skills/agent-browser/SKILL.md` and run `./node_modules/.bin/agent-browser skills get core`, then `./node_modules/.bin/agent-browser open <url>` and `./node_modules/.bin/agent-browser snapshot -i`.
5. Find the `dsh-patch-pack` config on the Plugins page: click **Install patches**, turn on the feature switch you want to verify and restart DSH as prompted.
6. Observe the page behavior and record the result; turn the switch off and confirm the original behavior returns.
7. Clean up: `DSH_HOME=$PWD/playground/.home vpx tools/playground.ts reset`.

## Manual checklist

| Feature id                    | Web check                                                                                                                                                        |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dsh-client-ui-chat`          | For an assistant message line starting with a Markdown file link, select from the link text through the line and the Quote text action appears                   |
| `dsh-client-ui-sidebar-files` | The files page shows the search bar by default; opening a file from the files page replaces the page tab; the current file row scrolls to the middle of the tree |
| `dsh-client-ui-workspace`     | The workspace row menu shows Move to top                                                                                                                         |
| `dsh-exec-host`               | Needs the Electron V8 vs remote V8 difference; not covered by the playground, verify on a real Desktop                                                           |
