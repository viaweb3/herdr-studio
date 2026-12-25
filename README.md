# Herdr Studio

A remote-first workspace for [Herdr App](https://github.com/herdrdev/herdr-app) on macOS. Open a project, choose a terminal or coding agent, and keep its Git context in view. Studio uses Herdr's existing connection, terminal and worktree support.

| Light | Dark |
| --- | --- |
| ![Ledger workspace in Light](assets/light-workspace.png) | ![Ledger workspace in Dark](assets/dark-workspace.png) |
| ![Remote project browser](assets/light-projects.png) | ![Session picker](assets/dark-sessions.png) |

Captured in Herdr with a temporary Git repository. Select System appearance to follow macOS. The layout requests Maple Mono NF CN at 15 pt. Fonts are not bundled.

## Set up

Tested with Herdr App 0.1.21 and herdr-core 0.1.23. Open Herdr once, make its `herdr-app` CLI available on PATH and connect one trusted machine in Herdr. Install Python 3.9+ locally. The remote needs Python 3, Git and the commands you intend to launch.

```sh
git clone --branch v1.4.7 https://github.com/viaweb3/herdr-studio.git
cd herdr-studio
cp config/example.json config/local.json
```

Edit [the example](config/example.json) **in your local copy**. Set `machine` to the name shown in Herdr. Use absolute remote paths for `remoteHome`, `projectsDir` and `treesDir`. The latter two are browser shortcuts, not access boundaries.

Keep the five rows in order. Each row holds a label, icon ID, argument vector and optional hint. The first command must be `codex`. To use a remote wrapper, change the Claude command to e.g. `["claude-near"]`. The example's `agy-api` is a user-provided wrapper. Replace it if unavailable. Labels do not select authentication or enforce billing. Commands must work on the remote PATH without interactive aliases. Keep credentials out of arguments and config files.

```sh
./scripts/install --dry-run
./scripts/install
./scripts/verify
herdr-app do layout.switch --name studio
```

The installer writes the layout, two themes, six modules and a file manifest under `HERDR_APP_HOME` (default `~/.config/herdr-app`). It merges Studio shortcuts into `keys.json`, preserving unrelated entries but reformatting JSON. It refuses unmanaged collisions and edits to managed files. If you already have a personal Studio layout, keep it separate. No service or agent is installed.

## Daily use

Press **⌘⇧O** to browse remote folders or paste a path. Open a folder, then press **⌘N** and select a row. Choose *New worktree* to isolate a change. These are native terminal sessions. Launching an agent can incur provider charges.

| Shortcut | Action |
| --- | --- |
| ⌘P | Find projects and sessions |
| ⌘⇧N | Launch Codex directly in the focused directory |
| ⌘⇧K | Open Actions, including background sessions |
| ⌘⇧G | Inspect Git status and open native Changes |
| ⌘⇧R / ⌘⇧V | Prepare a review or verification brief |
| ⌘⇧H | Prepare a handoff to copy |
| ⌘⇧J / ⌘⇧U | Jump to attention / settle a tab |
| ⌘⇧F | Toggle focus mode |

Inspect generated text before sharing. Project paths, branches and notes can contain private information.

## Maintain

Edit `config/local.json` and rerun install and verify to change the machine or commands. Keep Herdr settings idle during installation. Writes are atomic per file, not across the entire install. To remove Studio, switch away first.

```sh
herdr-app do layout.switch --name main
./scripts/uninstall --dry-run
./scripts/uninstall
```

Herdr-generated editor metadata may remain. Local settings and remote repositories stay in place.

Run `python3 tests/run.py` with Node.js 18+ and the Herdr CLI on PATH for isolated installer and mocked behavior tests. No model calls are made. `./scripts/verify` separately checks installed file hashes, bindings, the agent catalog and each module with Herdr. During native checks, Studio builds the initial views without scanning remote folders, starting timers or waiting for shortcuts. Neither check authenticates your remote agents.

## License

Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE) for upstream attribution. This is an independent layout for Herdr.
