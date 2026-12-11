# ClaudeBuddy 实现计划

依据：[原型](http://127.0.0.1:8765/claude-buddy/design/prototype.html)、[全部画面](http://127.0.0.1:8765/claude-buddy/design/screens.html)、[decisions.md](decisions.md)、[skill-draft.md](skill-draft.md)、CodexBuddy `origin/main`（26.11.7）。

一次做完：下面列的功能在一次交付里全部做完，不分第一轮、第二轮。

## 1. 开工前的两件事

1. **定稿**。照 CodexBuddy 的规矩，没有定稿不写界面代码。用 `product-spec` skill 把原型和 decisions.md 合成 `design/approved-spec.md`，每条带编号（P-01、G-01 这类），测试按编号对。hwy 在顶部写下「定稿，可以开发」后才开工。
2. **回答第 8 节的 5 个问题**，答案写进定稿。

## 2. 仓库

- 新建 `~/dev/claude-buddy`（git），GitHub `hhwyt/claude-buddy`，安装包发在 `hhwyt/claude-buddy-releases`，和 CodexBuddy 一样。
- `design/` 原样移进仓库。
- 协议 CC BY-NC-SA 4.0，版权人 hhwyt，和 CodexBuddy 一样。
- `CLAUDE.md` 照 CodexBuddy：文案全中文、写给不懂技术的人；测试覆盖率 85% 以上；没定稿不改界面；界面设计原则换成 ClaudeBuddy 的（白天全橙、晚上暗色橙，黄色只表示风险，红色只表示出错）。

## 3. 从 CodexBuddy 搬过来的（复制后改名，不重写）

| 搬什么 | CodexBuddy 里的文件 | 要改的 |
|---|---|---|
| 工程骨架 | `package.json`、`tsconfig*`、`vitest.config.ts`、`playwright*.ts`、`build/`、`scripts/lint-scan.mjs`、`scripts/check-spec-ids.mjs` | 名字、appId `app.claudebuddy`、图标；electronFuses 原样（runAsNode 关） |
| 签名远程配置 | `core/remote.ts`、`core/remote-key.ts`、`scripts/sign-remote-config.mjs`、`scripts/gen-signing-key.mjs`、`remote/` | 生成 ClaudeBuddy 自己的签名密钥；配置里加商城链接、社群码、提示词版本 |
| 普通更新和强制升级 | `core/updater.ts`、`core/delta.ts`、`ui/pages/update.ts`、`ui/pages/upgrade.ts` | 小橙点；升级失败可以「本次先跳过」；强制升级只拦 ClaudeBuddy 界面，不拦 Claude，守卫照常工作 |
| 联网检查 | `main/network-gate.ts`、`ui/components/network.ts` | 断网时只给「去社群咨询」和「重试」 |
| 右侧浏览器 | `main/browser.ts` | 去掉画中画，只留右侧面板；只放行 https；商城链接带 `utm_source=claudebuddy&v=版本` |
| 安全 | `main/hardening.ts`、`main/cipher.ts`、`core/redact.ts` | 令牌和住宅 IP 密码用 AES-256-GCM 加密存；文件 0600、目录 0700 |
| 去社群咨询、报错卡片、提示 | `ui/components/help.ts`、`toast.ts`、`dialog.ts` | 复制的内容换成检测结果加日志，密钥打码 |
| 社群、商城 | `ui/pages/community.ts`、`shop.ts` | 社群码同一份；商城三张卡换成住宅 IP / Claude KYC / Claude 会员 |
| 设置骨架、一键还原 | `ui/pages/settings.ts`、`core/restore.ts`、`core/backup.ts`、`core/guard.ts` | 还原的对象换成 ClaudeBuddy 加的覆写、守卫、skill 链接 |
| 发版 | `.claude/skills/release/`、`.github/workflows/*`、`scripts/publish-release.mjs`、`docs/release.md` | 仓库名；发版前先问普通还是强制；CI 只读权限 |

**不搬（Codex 专用）**：`vendors/`、`clone-*`、`sandbox-*`、`zh-*`、`bridge*`、`star-verify`、`key-probe`、`install-verify`、`models`、`onboarding`。

## 4. 要新写的

### 主进程 `electron/core`

| 模块 | 做什么 |
|---|---|
| `clash.ts` | 找 Clash Party：装没装、在不在跑、控制接口 socket（重载后会换）、代理端口；读写代理组（PUT /proxies）、热重载、读连接列表；全局覆写的写入和登记；Clash Party 自己的设置只在它退出后改 |
| `residential.ts` | HumansLive 订单：API 令牌和账号两种方式，取 IP、端口、账号、到期日；生成住宅链路覆写：住宅 IP 经第一跳（自动选延迟最低的美国节点）连出去，Claude 的域名只走住宅 IP，否则 REJECT。也支持用户填自己的固定 IP（host:port:用户名:密码） |
| `egress.ts` | 三路出口：直连、Cloudflare、Claude（以 claude.ai/cdn-cgi/trace 为准，ipify 备用）；延迟 |
| `checks.ts` | 15 项环境检测，和原型的「工具」页一一对应，每项给状态、显示值、修复方法、给 AI 的修复说明 |
| `purity.ts` | IP 纯净度（humanslive.ai/api/ip-check） |
| `ip-history.ts` | 近 30 天用过的出口 IP，给保护页和封号权重页的「30 天换了 N 个 IP」 |
| `prompts.ts` | 两段提示词：「开始」页的装 skill 提示词，「交给 AI 修复」的修复说明。文案放进签名配置，不发版也能改 |
| `fixes.ts` | 一键修复：切回住宅节点、修 DNS（关自动设置系统 DNS）、改时区（系统密码框）、打开防直连。改 Clash 前先关 Claude，改完核对通过再放行 |

### 后台守卫（窗口关了也在）

- **常驻进程**：Mac 用 LaunchAgent，Windows 用计划任务。每 30 秒核对一次出口；IP 不对就关掉 Claude，并阻止它再启动。后台核对时查不到 IP 不关（代理组已经锁死，只会连不上）；Claude 启动时查不到 IP 就不让它启动。时区门是可选项，默认开。
- **防直连**：直接用 `claude-no-ban-made-easy/netguard`。Mac 上用 LuLu，按 Anthropic 的签名识别 Claude 的所有进程，只放行本机代理和 fake-ip 网段；Windows 上用系统防火墙。代理断了，Claude 只会连不上。
- **拦截记录**：每次拦截写一条，设置里能看。
- 守卫没有单独的开关，只能用一键还原整个卸掉。

### 命令行 `claude-buddy` 和 skill

- `claude-buddy` 是 App 自带的命令行，和界面用同一套 `core`。实现方式照 CodexBuddy 的 `--run-script`（runAsNode 关着），外面包一层 shell 或 cmd。
- 命令：`status`、`setup`、`check`、`fix`、`renew`、`sync`、`restore`，输出给 AI 读：一张表，最后一行写结论。
- **skill** 按 `design/skill-draft.md` 写，随 App 打包。第一次启动时写到 `~/.claudebuddy/skill/`，升级时覆盖。
- **配置过程里要用户自己做的**：密码、令牌、订阅链接，由 `claude-buddy` 弹本机输入框让用户填，不经过 AI 对话；需要管理员权限的操作，弹系统密码框。
- **「等 AI 配好…」**：App 每 3 秒读一次 `claude-buddy status` 的结果，配好了就自己检测，然后进保护页。

### 界面 `ui/pages`

| 页面 | 内容 |
|---|---|
| `start.ts` | 开始：一段提示词 + 复制 → 等 AI 配好 |
| `protect.ts` | 雷达、状态词（LOCKED / WARNING / BLOCKED）、一句话 + 一键修复 + 交给 AI 修复、四个指标、剩余天数、软提示条 |
| `tools.ts` | 两个 Tab：Claude 环境检测、IP 纯净度检测（可以查别的 IP）；交给 AI 修复 |
| `learn.ts` | 封号权重：IP 稳定 / 支付 / 其他 |
| `shop.ts`、`community.ts`、`settings.ts` | 见第 3 节；设置里加「AI skill · 复制安装提示词」 |
| 组件 | 雷达（SVG）、软提示条、系统通知、更新小橙点、白天和晚上两套色（`tokens.css`，跟随系统） |

## 5. 测试和验收

- **单元和集成测试**（vitest，覆盖率 85% 以上）：每个 `core` 模块都用假服务测：
  - 假 Clash 控制接口（socket）
  - 假 trace 和 ipify
  - 假 HumansLive 订单和纯净度 API
  - 假签名配置服务器
- **界面测试**（playwright）：`screens.html` 里的 21 个画面各截一张基准图，白天和晚上各一套，Mac 和 Windows 各一份；每个按钮按定稿编号点一遍。
- **真机验收**：在 hwy 的 Mac 上，换一个新建的 macOS 用户账户做，不动日常环境。改 Clash 前先关 Claude；要重启 Clash Party 时先问 hwy。
  1. 新账户里只装 ClaudeBuddy，把「开始」页的提示词粘给 Codex，从头配到保护中。claude-guard 那套 skill 从没在干净电脑上跑通过，这一步顺带补上。
  2. ippure.com/claude 通过（截图）。
  3. 退出 Clash Party：Claude 连不上，别的程序照常上网。
  4. 把 Claude 组切到机场节点：守卫在 30 秒内关掉 Claude，并且 Claude 再也打不开。
  5. 时区改成上海：Claude 启动被拦。
  6. 发一个强制版本：界面被拦，Claude 照常能用；下载失败可以跳过。
- **Windows**：在 My Windows 上做同样的第 1、3、4 步。

## 6. 做的顺序

一次交付，内部按依赖排：

1. 骨架和搬过来的部分，能打包、能跑、联网检查和升级都通
2. `clash` / `egress` / `checks` / `residential` 加上假服务和测试
3. 守卫、netguard、`claude-buddy`、skill
4. 七个页面，对着定稿编号做，截基准图
5. 真机验收（第 5 节），修问题
6. README（下载在最前，中英两份）、发第一个版本 `26.11.1` 或 `26.12.1`

可以并行的：第 2 步和第 4 步的页面（先用假数据），开两个会话。要不要开由 hwy 定。

## 7. 风险

- **阻止 Claude 启动**：Mac 上没有官方办法拦住别的 App 启动。做法是守卫盯进程，一启动就核对，不合格就立刻关掉；再加 netguard，保证 Claude 在被关掉之前也连不出去。要在真机上证明这几百毫秒里 Claude 一个包都发不出去。
- **Clash Party 版本变化**：覆写格式、控制接口、设置文件都可能随它升级而变。检测里要报出 Clash Party 版本，并在 v2.0.5 和下一个版本上各测一次。
- **用 AI 来配**：每个人的 AI 能力和权限不同，Codex 的沙箱还会挡住联网和写主目录。skill 开头要照 claude-guard 写清楚怎么申请沙箱外运行；`claude-buddy setup` 要能从任何一步断开后接着做。
- **Claude KYC 商品**：ClaudeBuddy 只放入口，商品是否上架、怎么写，由 humanslive.ai 那边定。

## 8. 已定（hwy 2026-11-26）

1. **Clash Party**：ClaudeBuddy 不帮装。skill 里写清楚怎么装（只从官方 GitHub 发布页下载、按芯片选包、装的时候用户自己输系统密码），用户的 AI 执行 skill 时去装。
2. **没在 HumansLive 买 IP 的用户**：能用。skill 让用户在本机弹窗里填自己的固定 IP（host:port:用户名:密码），商城只做推荐。
3. **平台**：Mac 和 Windows 一起发。
4. **视觉**：以后定的为准（白天全橙、晚上暗色橙，不用绿），定稿时删掉「主按钮纯黑、状态色绿」。
5. **仓库**：`hhwyt/claude-buddy` 先私有，以后公开；README 中英双语（README.md 英文 + README.zh-CN.md 中文）；协议和 CodexBuddy 一样（CC BY-NC-SA 4.0，版权人 hhwyt，贡献者先签 CLA）。`CLAUDE.md` 照 CodexBuddy 写，测试部分照搬：
   - 覆盖率 `electron/**` 和 `ui/**` 的行、分支、函数、语句都 ≥ 85%，`electron/core/**` ≥ 95%；门槛写在 `vitest.config.ts`，不许调低，`npm run test:cov` 低于就不合格。
   - 测试分五层，定稿里每条都写明用哪几层验：L1 单元（纯函数）、L2 集成（假服务 + 沙盒目录，不碰真机）、L3 界面组件（happy-dom）、L4 端到端（playwright 驱动打包好的 App，截基准图）、真机（hwy 的 Mac / My Windows，会碰真实网络和 Clash 的功能必须真机走通才算完成）。
   - 提交前 `npm run lint`、`npx vitest run` 都过；`npm run check:ids` 保证定稿里每个编号都有测试。

## 9. 已定（hwy 2026-11-26，第二批）

1. 先出 `approved-spec.md`（已写好草稿），hwy 写下「定稿，可以开发」再开工。
2. 定稿后另开一个新会话专门开发，用 `plan.md` 和 `approved-spec.md` 交接。
3. 仓库私有期间只在 hwy 的 Mac 和 My Windows 上自测，不对外发安装包；公开时发布仓库一起公开。
