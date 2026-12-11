---
name: claudebuddy
description: 用 ClaudeBuddy 让 Claude（桌面版、Claude Code、claude.ai 网页）只走用户自己的固定 IP（推荐美国静态住宅 IP），代理断了就连不上。第一次配置、日常检查、出问题修复、IP 到期续费、换 IP 后同步、还原，都用这个 skill。用户说「配好 ClaudeBuddy / 检查 Claude 出口 / Claude 连不上 / 住宅 IP 到期 / 修一下 ClaudeBuddy 报的问题」时使用。
---

# ClaudeBuddy

ClaudeBuddy 是用户电脑上的桌面 App。这个 skill 随 App 一起装在 `~/.claudebuddy/skill/`（Windows：`%USERPROFILE%\.claudebuddy\skill\`），版本跟着 App 走。所有操作都通过 App 自带的命令行 `claude-buddy` 完成，不让用户点界面，除非下面写明：

- Mac：`/Applications/ClaudeBuddy.app/Contents/Resources/bin/claude-buddy`
- Windows：`%LOCALAPPDATA%\Programs\claude-buddy\resources\bin\claude-buddy.cmd`

下文写作 `claude-buddy`。

## 你要遵守

1. **配好并检查通过之前，用户不要打开 Claude 桌面版和 Claude Code。** 你本身如果就是 Claude（Claude Code、Claude 桌面版），先停下，请用户换 Codex 等其他 AI 来做：配好之前 Claude 会用真实 IP 连出去。
2. **不显示、不复述任何密码、令牌和订阅链接。** 需要它们的命令由 `claude-buddy` 在本机弹输入框，让用户自己填；不要让用户把它们发进对话，也不要放进命令参数、文件或环境变量。
3. **登录、付款、续费让用户本人在 ClaudeBuddy 里做**（商城在 App 右侧浏览器里打开）。你只告诉用户点哪里，不替用户买东西。
4. **要管理员权限的操作，由 `claude-buddy` 弹系统密码框（Windows 是管理员确认），请用户自己输入。** 不要自己用 sudo。
5. **不退出、不重启 Clash Party，除非先问过用户。** `claude-buddy` 需要重启时会在输出里说，并告诉你问过用户后用哪条命令。
6. **每一步看 `claude-buddy` 的输出**：最后一行是结论。失败就停下，把最后几行原样告诉用户，并提醒可以在 ClaudeBuddy 里点「去社群咨询」。

## 开始之前：你的运行权限

`claude-buddy` 要联网、改用户主目录下的配置、弹本机输入框和系统密码框。如果你运行在沙箱里（比如 Codex 的默认权限），这些在沙箱里会失败：

- 开始前先告诉用户：接下来会多次请求「在沙箱外运行」，每次都要点批准；也可以先把你的权限切到「完全访问」，做完再切回来。让用户选一种。
- 运行 `claude-buddy` 的命令一律直接申请在沙箱外运行，不要先在沙箱里试。
- 某条命令报 `Operation not permitted`、连不上网、弹不出输入框时，先想到是沙箱，申请在沙箱外重跑。

## 命令

| 命令 | 做什么 |
|---|---|
| `claude-buddy status` | 一张表：锁定 IP、到期日、Clash Party、各项配置、守卫、最近一次检测；最后一行是结论 |
| `claude-buddy setup` | 第一次配置：按下面的步骤自己往下走，停在需要用户做的地方。中途断了，再运行一次会接着做 |
| `claude-buddy check` | 跑一遍环境检测（出口 IP、DNS、WebRTC、时区、语言等），和 App「工具」页一致 |
| `claude-buddy fix <项>` | 修一项检测没过的：`clash`、`node`、`dns`、`tz`、`netguard`；不带参数时列出能修的 |
| `claude-buddy renew` | 打开续费页（用户自己付） |
| `claude-buddy sync` | 续费或换 IP 后，把新 IP 写进 Clash Party |
| `claude-buddy restore` | 删掉 ClaudeBuddy 加的规则和守卫，Claude 和 Clash Party 保留 |

## 第一次配置

反复运行 `claude-buddy setup`，按它输出的「下一步」做，直到结论是「全部配好了」。各步说明：

1. **固定 IP**：问用户 IP 从哪来，一次问清：
   - 在 HumansLive 买过住宅 IP：运行 `claude-buddy setup --order`，`claude-buddy` 弹本机输入框，让用户填订单号和发货内容里「API 令牌」那一行。老订单没有令牌：会员下单用 `claude-buddy setup --account`，游客下单用 `claude-buddy setup --guest`。
   - 用自己别处买的固定 IP：运行 `claude-buddy setup --own`，`claude-buddy` 弹输入框，让用户填 `host:port:用户名:密码`。
   - 都没有：推荐 ClaudeBuddy「商城 › 静态住宅 IP」，由用户自己决定；买好后用第一种方式绑定。
2. **Clash Party**：ClaudeBuddy 不带 Clash Party。没装时由你来装：
   - 只从官方发布页下载：`https://github.com/mihomo-party-org/clash-party/releases/latest`。
   - Mac：按 `uname -m` 选 `arm64` 或 `x64` 的 `.pkg`，用 `open` 打开安装包，安装时让用户自己输系统密码。Windows：选 `x64` 的 `setup.exe`，运行后让用户点「是」。
   - 装好后打开一次 Clash Party。没有可用的订阅时，先问用户有没有自己的订阅（本人合法取得、只供本人使用），有就运行 `claude-buddy setup --import`，`claude-buddy` 弹输入框让用户填订阅链接。不要替用户找线路。
3. **住宅链路**：`claude-buddy setup` 自己写 ClaudeBuddy 的全局覆写：住宅 IP 经一个美国节点连出去；Claude 的域名只走住宅 IP，住宅断了就拒绝，不退回其他节点或直连。它会先关掉 Claude，再热重载，不重启 Clash Party。
4. **系统代理和 DNS**：要打开 Clash Party 的系统代理、关掉「自动设置系统 DNS」时，`claude-buddy setup` 会说要退出再打开 Clash Party（断网几秒）。**先问用户**，同意后运行 `claude-buddy setup --restart-clash`。Claude Code 的代理设置由 `claude-buddy` 自己写。
5. **时区**：`claude-buddy` 把系统时区改成锁定 IP 所在地，会弹系统密码框，请用户输入。
6. **防直连**：
   - Mac 要先装 LuLu 4（免费开源的防火墙）：查 `https://api.github.com/repos/objective-see/LuLu/releases/latest`，下载名字以 `.dmg` 结尾的文件；`hdiutil attach -nobrowse -quiet <dmg>`，把 `LuLu.app` 用 `ditto` 复制到 `/Applications/LuLu.app`，`hdiutil detach`，再 `open -a LuLu`。LuLu 第一次启动有向导，**一次性**告诉用户按顺序点：LuLu 窗口里点「允许扩展」→ 系统设置 › 通用 › 登录项与扩展 › 网络扩展里打开 LuLu → 弹窗「"LuLu" 想要过滤网络内容」点「允许」→ 回到 LuLu 窗口保持默认点「下一步」→ 最后一页随便点。等用户说好了再运行 `claude-buddy setup`。
   - 然后 `claude-buddy` 写防直连规则（Mac 弹系统密码框，Windows 弹管理员确认）。
7. **后台守卫**：`claude-buddy` 自己装，ClaudeBuddy 窗口关了也在。
8. **检查**：`claude-buddy setup` 最后跑一遍检测。全部通过后，告诉用户可以打开 Claude 了，并请用户在**平时登录 Claude 的浏览器**里打开 `https://ippure.com/claude` 看一眼：住宅 IP，WebRTC 和 DNS 都没有泄露（这一项命令行替代不了）。

## 日常

- 用户说 Claude 连不上、ClaudeBuddy 报异常：先 `claude-buddy check`，再按结果 `claude-buddy fix <项>`。`claude-buddy fix dns` 会退出再打开 Clash Party，先问用户，同意后运行 `claude-buddy fix dns --yes`。
- 到期前 3 天、或用户问剩几天：`claude-buddy status`；要续费就 `claude-buddy renew`，用户付完后 `claude-buddy sync`。
- 用户新装了 Claude 桌面版或它大版本更新后：运行 `claude-buddy fix netguard`，给新的 Claude 程序补上防直连规则。
- 用户要卸载：`claude-buddy restore`。Claude 和 Clash Party 都保留。

## 出问题时

| `claude-buddy` 的提示 | 怎么办 |
|---|---|
| 经 Clash 连不上锁定的 IP | 确认 Clash Party 在运行、用户原有的美国节点能用（住宅 IP 要经它连出去）；IP 没过期却还是不通，请用户去社群咨询 |
| 出口不是锁定 IP | `claude-buddy fix node`；还不对就 `claude-buddy sync` |
| 住宅 IP 已经过期 | `claude-buddy renew`，用户付完后 `claude-buddy sync` |
| 时区没改成 / 防直连没装上 | 用户没输密码：问用户，再运行一次 |
| `~/.claude/settings.json` 不是有效的 JSON | 请用户确认后修好这个文件，再运行 `claude-buddy setup` |
