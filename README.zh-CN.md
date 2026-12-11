# ClaudeBuddy

[English](README.md) | **简体中文**

## 三种用法

| 用法 | 适合谁 | 怎么用 |
|---|---|---|
| 图形界面 | 所有人 | 打开 ClaudeBuddy，看保护、工具、商城等页面 |
| 命令行 `claude-buddy` | 习惯用终端的人 | `claude-buddy status / setup / check / fix …`，和界面是同一套代码 |
| skill | Codex 等 AI | AI 读 skill，替你运行 `claude-buddy`：配置、检测、修复 |

## 安装

把下面这段话粘给 Codex 等其他 AI（不要用 Claude，配好之前它会走真实 IP）：

```
帮我装好 ClaudeBuddy 并配好：按 https://github.com/hhwyt/claude-buddy/blob/main/README.zh-CN.md 里「给 AI 看 · 安装」一节操作，装好 App 和它的 skill，然后按 skill 帮我配好，让 Claude 只走我的固定 IP。
```

AI 会下载安装 App、链接 skill、运行 `claude-buddy setup`。密码、令牌和订阅链接都由你在本机弹出的输入框里填，不发进 AI 对话。

### 自己下载安装

打开 **[最新版本下载页](https://github.com/hhwyt/claude-buddy-releases/releases/latest)**，按你的电脑选一个文件：

| 电脑 | 下载哪个 | 怎么装 |
|---|---|---|
| Windows 10 / 11 | `ClaudeBuddy-Setup-<版本号>.exe` | 双击安装。如果提示「Windows 已保护你的电脑」，点「更多信息 → 仍要运行」。 |
| Mac（Intel 和 Apple 芯片都行） | `ClaudeBuddy-<版本号>.dmg` | 打开后把 ClaudeBuddy 拖进「应用程序」。第一次打开时右键 App 选「打开」。 |

装好以后有新版本，App 会自己提示更新，不用再回来下载。

> **仅限非商业使用。** ClaudeBuddy 采用 [CC BY-NC-SA 4.0](LICENSE) 协议：个人和非商业使用免费；**不允许商用**；改过的版本必须按同一协议公开。

**让 Claude 永远只走你自己的同一个固定 IP，防封号。**

- **只守一条**：Claude 桌面版、Claude Code、claude.ai 网页永远只用同一个固定 IP。出任何故障，结果只能是 Claude 连不上，不能是 Claude 换了别的 IP。
- **交给 AI 来配**：第一次打开只有一段话，粘给 Codex 等其他 AI，它按 ClaudeBuddy 自带的 skill 和命令行 `claude-buddy` 把一切配好。
- **后台守卫**：窗口关了也在。每 30 秒核对一次出口；IP 不对就关掉 Claude，并且不让它再启动。
- **防直连**：代理断了，Claude 也发不出一个包（Mac 用 LuLu，Windows 用系统防火墙）。
- **15 项环境检测**：三路出口、Clash、代理组、时区、WebRTC、DNS、时钟、语言等，出问题一键修复，或者「交给 AI 修复」。
- **IP 纯净度**：查你的 IP，也能查任意 IP。
- **一键还原**：删掉 ClaudeBuddy 加的规则和守卫，Claude 和 Clash Party 都保留。

支持 macOS（Intel 和 Apple 芯片）和 Windows 10 / 11。需要 [Clash Party](https://github.com/mihomo-party-org/clash-party) 和一个固定 IP（推荐美国静态住宅 IP；在别处买的固定 IP 也能用）。

## 怎么用

**第一次打开**

「保护」页只有一段话和「复制」。把它粘给 Codex 等其他 AI（不要用 Claude，配好之前它会走真实 IP）。AI 会：

1. 把 ClaudeBuddy 的 skill（随 App 装在 `~/.claudebuddy/skill`）链接进它的 skill 目录；
2. 用命令行 `claude-buddy setup` 一步步配好：固定 IP 从哪来、装 Clash Party、写住宅链路、系统代理和 DNS、时区、防直连、后台守卫，最后检测。
   密码、令牌、订阅链接由 `claude-buddy` 在本机弹输入框让你自己填，不经过 AI 对话；要管理员权限的地方弹系统密码框。

配好以后 App 自己发现，跑一遍检测，通过就进「保护」页，并发一条系统通知。

**保护**：雷达和一个状态词（LOCKED / WARNING / BLOCKED）；出问题时一句大白话、一键修复和「交给 AI 修复」；下面一排 IP、已锁定时长、延迟、纯净度，以及剩余天数和续费。

**工具**：Claude 环境检测（15 项）和 IP 纯净度检测。

**封号权重**：IP 稳定、支付、其他，按影响从大到小。

**商城**：静态住宅 IP、Claude KYC、Claude 会员，在右侧浏览器里打开，微信 / 支付宝付款。

**社群**：作者的微信和小红书。每个报错旁边都有「去社群咨询」：先复制检测结果和日志（密钥打码），再打开社群页。

**设置**：守卫（状态、锁定 IP、时区检查、防直连、拦截记录）、通用（开机自启、AI skill、自动续费、Clash 重写规则、账号）、关于（版本、导出日志、一键还原）。

## 命令行 `claude-buddy`

| 命令 | 做什么 |
|---|---|
| `claude-buddy status` | 一张表：锁定 IP、到期、Clash Party、各项配置、守卫、最近一次检测；最后一行是结论 |
| `claude-buddy setup` | 第一次配置，从中断的地方接着做 |
| `claude-buddy check` | 跑一遍环境检测 |
| `claude-buddy fix <项>` | 修一项：`clash`、`node`、`dns`、`tz`、`netguard` |
| `claude-buddy renew` | 打开续费页 |
| `claude-buddy sync` | 续费或换 IP 后，把新 IP 写进 Clash Party |
| `claude-buddy restore` | 一键还原 |

位置：Mac `/Applications/ClaudeBuddy.app/Contents/Resources/bin/claude-buddy`，Windows `%LOCALAPPDATA%\Programs\claude-buddy\resources\bin\claude-buddy.cmd`。

## 隐私和安全

- **密钥只在你的电脑上。** 令牌、住宅 IP 密码用 AES-256-GCM 加密存，文件只有你自己能读（0600 / 0700）；不出现在命令参数、日志、复制的报错和 AI 对话里。
- **不碰你的 Clash Party 运行。** 规则写成全局覆写并热重载，不退出、不重启 Clash Party；必须重启时先问你。改 Clash 之前先关 Claude，改完核对通过再放行。
- **签名的远程配置。** 版本、商城链接、社群码和「开始」那段话来自 [`remote/config.json`](remote/config.json)，用 Ed25519 签名，签名不对的副本一律不用。
- **右侧浏览器** 用自己的会话，只开 https 页面。

## 给 AI 看

你在读这一节，是因为用户让你安装 ClaudeBuddy，或者配好它的开发环境。两种情况都要遵守：

- 你如果是 Claude（Claude Code、Claude 桌面版），先停下，请用户换 Codex 等其他 AI：配好之前，Claude 会用用户的真实 IP 连 Anthropic。
- 不索要、不显示、不复述密码、令牌和订阅链接，这些由 `claude-buddy` 弹本机输入框让用户填。
- 管理员弹窗、Windows SmartScreen、登录和付款由用户自己点；告诉用户点哪里，然后等。
- 哪一步失败就停下，把最后几行输出给用户看。

### 安装

1. 确认系统和芯片（Mac 用 `uname -sm`；Windows 用 `$env:PROCESSOR_ARCHITECTURE`）。
2. 从 `https://api.github.com/repos/hhwyt/claude-buddy-releases/releases/latest` 取最新版本，下载这台电脑对应的文件：Mac 下 `ClaudeBuddy-<版本号>.dmg`（Intel 和 Apple 芯片通用），Windows 下 `ClaudeBuddy-Setup-<版本号>.exe`。
3. 安装。
   - Mac：挂载 dmg，把 `ClaudeBuddy.app` 拷到 `/Applications`，再卸载 dmg。App 还没做公证，所以要运行 `xattr -dr com.apple.quarantine /Applications/ClaudeBuddy.app`（效果和右键「打开」一样，只对这个 App）。
   - Windows：运行 exe。它只给当前用户安装，不用管理员权限，装在 `%LOCALAPPDATA%\Programs\ClaudeBuddy`。如果弹出 SmartScreen，由用户点「更多信息 → 仍要运行」。
4. 打开一次 ClaudeBuddy。它每次启动都会把 skill 写到 `~/.claudebuddy/skill`（Windows 是 `%USERPROFILE%\.claudebuddy\skill`）。
5. 把这个目录链接进你自己的 skill 目录，名字叫 `claudebuddy`：Codex 是 `~/.codex/skills/claudebuddy`，Claude Code 是 `~/.claude/skills/claudebuddy`（Windows 上是 `%USERPROFILE%` 下的同名路径，用目录联接）。
6. 读这个 skill，从 `claude-buddy setup` 开始照做。`claude-buddy check` 全部通过后，告诉用户可以打开 Claude 了。

### 开发

1. 检查有没有 git 和 Node.js 22（`node -v`）；没有就告诉用户怎么装，然后等用户装好。
2. `git clone https://github.com/hhwyt/claude-buddy.git`，再 `cd claude-buddy`。
3. `npm ci`。
4. 跑 `npm run lint`、`npm run test:cov`（覆盖率至少 85%，`electron/core` 至少 95%）和 `npm run check:ids`。刚 clone 下来就应该全部通过；有一项没过就停下报告。
5. `npm start` 启动开发版，给用户看。
6. 改代码前先读 [CLAUDE.md](CLAUDE.md) 和 [CONTRIBUTING.md](CONTRIBUTING.md)。测试都在一次性沙盒里跑；`test/real` 里的真机测试不要在用户日常用的账户上跑。

## 怎么做的

只用 [Electron](https://www.electronjs.org/) 和 TypeScript。

```
electron/
  app.ts          入口：窗口、命令行 claude-buddy、后台守卫三种运行方式
  core/           纯逻辑：远程配置、住宅 IP 订单、Clash 覆写、15 项检测、守卫判断、配置步骤
  main/           主进程：总控 engine、IPC、更新、右侧浏览器、守卫进程、加密
  platform/       macOS 和 Windows：进程、时区、DNS、输入框、防直连、开机启动
  cli/            claude-buddy
ui/               界面（TypeScript + CSS，编译到 ui/build/）
resources/        随 App 打包：claude-buddy、防直连脚本、skill
remote/           远程配置和签名
test/             单元、集成、界面、端到端、真机测试
```

## 开发

把下面这段话粘给 Codex 等 AI，它会帮你把开发环境配好：

```
帮我配好 ClaudeBuddy 的开发环境：按 https://github.com/hhwyt/claude-buddy/blob/main/README.zh-CN.md 里「给 AI 看 · 开发」一节操作，clone 仓库、装好依赖、跑通测试，再启动开发版给我看。
```

也可以自己来，需要 Node.js 22：

```bash
npm install
npm start            # 编译并运行
npm test             # 单元、集成、界面测试
npm run test:cov     # 同上，带覆盖率（门槛 85%，core 95%）
npm run test:e2e     # 端到端：真的 Electron App，沙盒里跑，对着假服务
npm run lint         # 类型检查和源码扫描
npm run check:ids    # 定稿里每个编号都有测试
```

测试不碰你电脑上真的 Clash Party、Claude 和系统设置：每次都在一次性的沙盒里跑。

## 打包

```bash
npm run dist         # Windows：release/ClaudeBuddy-Setup-<版本>.exe
npm run dist:mac     # macOS：release/ClaudeBuddy-<版本>.dmg（Intel + Apple 芯片）
```

安装包还没有用付费证书签名。版本号是「年.月.第几版」（26.11.1 是 2026 年 11 月第 1 版）。发版见 [docs/release.md](docs/release.md)。

## 参与贡献

欢迎任何人提 Pull Request。第一次提之前请先看 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 商务联系

商务合作或商业授权，加作者（黄金金不AI）微信，备注「商务」。

<img src="docs/images/wechat-contact.png" alt="黄金金不AI 的微信二维码" width="220">

## 请作者喝杯咖啡

如果 ClaudeBuddy 帮到了你，可以用微信请作者喝杯咖啡。

<img src="docs/images/wechat-pay.png" alt="黄金金不AI 的微信收款码" width="220">

## 协议

[CC BY-NC-SA 4.0](LICENSE)。Copyright (C) 2026 [hhwyt](https://github.com/hhwyt)。

**不允许商用。** 你可以为个人和其他非商业目的阅读、运行和修改 ClaudeBuddy。未经版权方另行商业授权，不得出售、打包进付费产品或服务，或在企业经营中使用。改过的版本如要分享，必须署名原作，并按同一协议公开。
