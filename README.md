# ClaudeBuddy

**English** | [简体中文](README.zh-CN.md)

## Three ways to use it

| Way | For | How |
|---|---|---|
| The app | everyone | Open ClaudeBuddy: Protect, Tools, Shop and the other pages |
| The `claude-buddy` command line | people who like a terminal | `claude-buddy status / setup / check / fix …`, the same code as the app |
| The skill | Codex and other AIs | The AI reads the skill and runs `claude-buddy` for you: setup, checks, fixes |

## Install

Copy this into Codex or another AI (not Claude: until setup is done Claude would use your real IP):

```
Install and set up ClaudeBuddy for me: follow the "For AI agents · Install" section of the README at https://github.com/hhwyt/claude-buddy. Install the app and its skill, then follow the skill to set it up so that Claude only ever uses my fixed IP.
```

The AI downloads the app, installs it, links the skill and runs `claude-buddy setup`. Passwords, tokens and subscription links are typed by you into local input boxes, never into the AI chat.

### Install by hand

Open the **[latest release](https://github.com/hhwyt/claude-buddy-releases/releases/latest)** and pick the file for your computer:

| Computer | File | Install |
|---|---|---|
| Windows 10 / 11 | `ClaudeBuddy-Setup-<version>.exe` | Double-click it. If Windows says "Windows protected your PC", choose More info → Run anyway. |
| Mac (Intel or Apple silicon) | `ClaudeBuddy-<version>.dmg` | Open it and drag ClaudeBuddy into Applications. The first time, right-click the app and choose Open. |

Once installed, the app tells you when a new version is out; you don't need to come back here.

> **Noncommercial only.** ClaudeBuddy is licensed under [CC BY-NC-SA 4.0](LICENSE): free for personal and noncommercial use; commercial use is not permitted; modified versions must be shared under the same license.

**Keep Claude on one fixed IP of your own, always.**

- **One rule**: Claude desktop, Claude Code and claude.ai always use the same fixed IP. Whatever breaks, the result can only be "Claude cannot connect", never "Claude used another IP".
- **Set up by your AI**: the first screen is one paragraph to paste into Codex or another AI; it follows the skill shipped with ClaudeBuddy and its command line `claude-buddy`.
- **Background guard**: keeps running with the window closed. It checks the exit every 30 seconds; on a wrong IP it closes Claude and keeps it from starting again.
- **No direct path**: if the proxy goes down, Claude cannot send a single packet (LuLu on Mac, the built-in firewall on Windows).
- **15 checks**: three exits, Clash, the proxy group, time zone, WebRTC, DNS, clock, languages and more, each with a one-click fix or a brief for your AI.
- **IP purity**: for your IP or any other.
- **One-click restore**: removes ClaudeBuddy's rules and guard; Claude and Clash Party stay.

Runs on macOS (Intel and Apple silicon) and Windows 10 / 11. Needs [Clash Party](https://github.com/mihomo-party-org/clash-party) and a fixed IP (a US static residential IP is recommended; one bought elsewhere works too).

## How it works

**First run**

The 保护 (Protect) page shows one paragraph and a copy button. Paste it into Codex or another AI (not Claude: until setup is done it would use your real IP). The AI links ClaudeBuddy's skill (installed with the app in `~/.claudebuddy/skill`) into its own skills and runs `claude-buddy setup`, step by step: where the fixed IP comes from, Clash Party, the residential route, system proxy and DNS, time zone, the firewall rules, the background guard, and a final check. Passwords, tokens and subscription links are typed by you into local input boxes, never into the AI chat; admin steps show the system password box.

When setup is done the app notices by itself, runs the checks and, once they pass, shows the Protect page and a system notification.

**Pages**: Protect (radar, LOCKED / WARNING / BLOCKED, one plain sentence with a one-click fix, IP, locked time, latency, purity, days left), Tools (the 15 checks and IP purity), Ban weights (IP stability, payment, the rest), Shop (static residential IP, Claude KYC, Claude membership, opened in the built-in browser on the right), Community (the author's WeChat and Xiaohongshu; every error has 去社群咨询, which copies the check results and log with secrets masked), Settings (guard, general, about).

## The `claude-buddy` command line

| Command | What it does |
|---|---|
| `claude-buddy status` | One table: locked IP, expiry, Clash Party, every setup step, guard, last check; the conclusion on the last line |
| `claude-buddy setup` | First-time setup; resumes where it stopped |
| `claude-buddy check` | Runs the checks |
| `claude-buddy fix <item>` | Fixes one: `clash`, `node`, `dns`, `tz`, `netguard` |
| `claude-buddy renew` | Opens the renewal page |
| `claude-buddy sync` | Writes a renewed or changed IP into Clash Party |
| `claude-buddy restore` | One-click restore |

Where: Mac `/Applications/ClaudeBuddy.app/Contents/Resources/bin/claude-buddy`, Windows `%LOCALAPPDATA%\Programs\claude-buddy\resources\bin\claude-buddy.cmd`.

## Privacy and security

- **Secrets stay on your computer**, encrypted with AES-256-GCM in owner-only files (0600 / 0700); never in command arguments, logs, copied reports or the AI chat.
- **Your Clash Party keeps running.** Rules are a global override, hot-reloaded; ClaudeBuddy never quits or restarts Clash Party without asking. Claude is closed before Clash changes and only let through after the exit is checked.
- **Signed remote settings.** Version, shop links, community codes and the first-run paragraph come from [`remote/config.json`](remote/config.json), signed with Ed25519; any copy with a bad signature is ignored.
- **The built-in browser** has its own session and opens https pages only.

## For AI agents

You are reading this because a user asked you to install ClaudeBuddy or set up its development environment. Rules for both:

- If you are Claude (Claude Code, Claude desktop), stop and ask the user to switch to Codex or another AI: until setup is done, Claude would reach Anthropic from the user's real IP.
- Never ask for, show or repeat passwords, tokens or subscription links. `claude-buddy` asks the user in local input boxes.
- Admin prompts, Windows SmartScreen, logins and payments are the user's to click; tell them what to click and wait.
- If a step fails, stop and show the user the last lines of output.

### Install

1. Find the OS and CPU (`uname -sm` on Mac; on Windows `$env:PROCESSOR_ARCHITECTURE`).
2. Get the latest release from `https://api.github.com/repos/hhwyt/claude-buddy-releases/releases/latest` and download the asset for this computer: Mac `ClaudeBuddy-<version>.dmg` (Intel and Apple silicon), Windows `ClaudeBuddy-Setup-<version>.exe`.
3. Install it.
   - Mac: mount the dmg, copy `ClaudeBuddy.app` to `/Applications`, unmount. The app is not notarized yet, so run `xattr -dr com.apple.quarantine /Applications/ClaudeBuddy.app` (the same as right-click → Open, for this app only).
   - Windows: run the exe. It installs for the current user, no admin needed, to `%LOCALAPPDATA%\Programs\ClaudeBuddy`. If SmartScreen appears, the user clicks More info → Run anyway.
4. Open ClaudeBuddy once. On every start it writes its skill to `~/.claudebuddy/skill` (Windows `%USERPROFILE%\.claudebuddy\skill`).
5. Link that folder into your own skills as `claudebuddy`: Codex `~/.codex/skills/claudebuddy`, Claude Code `~/.claude/skills/claudebuddy` (Windows: the same under `%USERPROFILE%`, as a directory junction).
6. Read the skill and follow it from `claude-buddy setup`. When `claude-buddy check` passes, tell the user Claude is ready.

### Develop

1. Check for git and Node.js 22 (`node -v`); if missing, tell the user how to install them and wait.
2. `git clone https://github.com/hhwyt/claude-buddy.git` and `cd claude-buddy`.
3. `npm ci`.
4. `npm run lint`, `npm run test:cov` (85% minimum, `electron/core` 95%) and `npm run check:ids`. All must pass on a fresh clone; if one fails, stop and report it.
5. `npm start` to run the development build, and show it to the user.
6. Before changing code, read [CLAUDE.md](CLAUDE.md) and [CONTRIBUTING.md](CONTRIBUTING.md). Tests run in a throw-away sandbox; never run the real-device tests in `test/real` on the user's everyday account.

## How it is built

[Electron](https://www.electronjs.org/) and TypeScript only.

```
electron/
  app.ts          entry: the window, the `claude-buddy` command line and the background guard
  core/           platform-free logic: remote config, residential orders, Clash override, checks, guard verdicts, setup steps
  main/           main process: the engine, IPC, updates, right-side browser, guard process, encryption
  platform/       macOS and Windows: processes, time zone, DNS, input boxes, firewall rules, login items
  cli/            claude-buddy
ui/               the interface (TypeScript + CSS, compiled to ui/build/)
resources/        shipped with the app: claude-buddy, the firewall scripts, the skill
remote/           remote config and its signature
test/             unit, integration, UI, end-to-end and real-device tests
```

## Develop

Copy this into Codex or another AI to get a working development setup:

```
Set up a ClaudeBuddy development environment for me: follow the "For AI agents · Develop" section of the README at https://github.com/hhwyt/claude-buddy. Clone the repo, install the dependencies, make the tests pass, then start the development build and show it to me.
```

Or by hand, with Node.js 22:

```bash
npm install
npm start            # build and run
npm test             # unit, integration and UI tests
npm run test:cov     # the same with coverage (85% minimum, core 95%)
npm run test:e2e     # end to end: the real Electron app, sandboxed, against fake servers
npm run lint         # type check and source scan
npm run check:ids    # every id in the approved spec has a test
```

Tests never touch your real Clash Party, Claude or system settings: every run uses a throw-away sandbox.

## Build

```bash
npm run dist         # Windows installer: release/ClaudeBuddy-Setup-<version>.exe
npm run dist:mac     # macOS: release/ClaudeBuddy-<version>.dmg (Intel + Apple silicon)
```

Builds are not signed with a paid certificate yet. Versions are year.month.n (26.11.1 is the first release of November 2026). Releasing is described in [docs/release.md](docs/release.md).

## Contributing

Pull requests from anyone are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) before your first one.

## Business

For business cooperation or a commercial license, add the author (黄金金不AI) on WeChat and mention "business".

<img src="docs/images/wechat-contact.png" alt="WeChat QR code of 黄金金不AI" width="220">

## Buy the author a coffee

If ClaudeBuddy helps you, you can buy the author a coffee with WeChat Pay.

<img src="docs/images/wechat-pay.png" alt="WeChat Pay code of 黄金金不AI" width="220">

## License

[CC BY-NC-SA 4.0](LICENSE). Copyright (C) 2026 [hhwyt](https://github.com/hhwyt).

**No commercial use.** You may read, run and modify ClaudeBuddy for personal and other noncommercial purposes. Selling it, bundling it into a paid product or service, or using it in a business is not permitted without a separate commercial license from the copyright holder. If you modify ClaudeBuddy and share it, you must credit the original and release your version under this same license.
