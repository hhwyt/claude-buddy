---
name: claudebuddy
description: 用 ClaudeBuddy 让 Claude（桌面版、Claude Code、claude.ai 网页）只走用户自己的美国静态住宅 IP，代理断了就连不上。第一次配置、日常检查、出问题修复、IP 到期续费、换 IP 后同步、还原，都用这个 skill。用户说「配好 ClaudeBuddy / 检查 Claude 出口 / Claude 连不上 / 住宅 IP 到期 / 修一下 ClaudeBuddy 报的问题」时使用。
---

# ClaudeBuddy

ClaudeBuddy 是用户电脑上的桌面 App。这个 skill 随 App 一起装在 `~/.claudebuddy/skill/`，版本跟着 App 走。所有操作都通过 App 自带的命令行 `claude-buddy` 完成（Mac：`/Applications/ClaudeBuddy.app/Contents/Resources/bin/claude-buddy`；Windows：`%LOCALAPPDATA%\Programs\ClaudeBuddy\resources\bin\claude-buddy.cmd`），不让用户点界面，除非下面写明。

## 你要遵守

1. 配好并检查通过之前，用户不要打开 Claude 桌面版和 Claude Code。你本身如果就是 Claude，先停下，请用户换 Codex 等其他 AI 来做。
2. 不显示、不复述任何密码、令牌和订阅链接；需要它们的命令由 `claude-buddy` 在本机弹窗让用户自己填。
3. 登录、付款、续费让用户本人在 ClaudeBuddy 里做；你只告诉用户点哪里。
4. 要管理员权限的操作，由 `claude-buddy` 弹出系统密码框，请用户输入。
5. 每一步看 `claude-buddy` 的输出；失败就停下，把最后几行原样告诉用户，并提醒可以在 ClaudeBuddy 里点「去社群咨询」。

## 命令

| 命令 | 做什么 |
|---|---|
| `claude-buddy status` | 一张表：账号、住宅 IP、到期日、Clash Party、守卫、最近一次检测 |
| `claude-buddy setup` | 第一次配置，按下面的步骤自己往下走，停在需要用户做的地方 |
| `claude-buddy check` | 跑一遍环境检测（出口 IP、DNS、WebRTC、时区、语言等），输出和 App「工具」页一致 |
| `claude-buddy fix <项>` | 修一项检测没过的；不带参数时列出能修的 |
| `claude-buddy renew` | 打开续费页（用户自己付） |
| `claude-buddy sync` | 续费或换 IP 后，把新 IP 写进 Clash Party |
| `claude-buddy restore` | 删掉 ClaudeBuddy 加的规则和守卫，Claude 和 Clash Party 保留 |

## 第一次配置（`claude-buddy setup` 的步骤）

1. **固定 IP**：在 HumansLive 买过的，请用户在 ClaudeBuddy 里登录，`claude-buddy` 自己取订单里的 IP；用自己别处买的固定 IP，`claude-buddy` 弹本机输入框让用户填 host:port:用户名:密码；都没有，推荐「商城 › 静态住宅 IP」，由用户决定，不替用户买。
2. **Clash Party**：ClaudeBuddy 不带 Clash Party。没装时由你来装：只从官方发布页 https://github.com/mihomo-party-org/clash-party/releases/latest 下载，按 `uname -m` 选 arm64 或 x64 的 pkg（Windows 选 exe 安装包），安装要输系统密码时请用户自己输；没有可用的订阅，`claude-buddy` 弹出本机输入框让用户填自己的订阅链接。
3. **住宅链路**：在 Clash Party 里加一个全局覆写：住宅 IP（SOCKS5）经一个美国节点连出去；Claude 的域名只走住宅 IP，住宅断了就拒绝，不退回其他节点或直连。
4. **兜底和环境**：打开系统代理和 TUN，关掉「自动设置系统 DNS」；装防直连守卫；时区改成住宅 IP 所在地。
5. **检查**：`claude-buddy check` 全部通过后，告诉用户可以打开 Claude 了。

## 日常

- 用户说 Claude 连不上、ClaudeBuddy 报异常：先 `claude-buddy check`，再按结果 `claude-buddy fix`。
- 到期前 3 天、或用户问剩几天：`claude-buddy status`；要续费就 `claude-buddy renew`，续完 `claude-buddy sync`。
