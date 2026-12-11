# ClaudeBuddy 定稿

> 开发授权（2026-11-26）：hwy 原话「按建议定」「代码逻辑可以参考 codex-buddy」「开工」。

依据：[原型](http://127.0.0.1:8765/claude-buddy/design/prototype.html)、[全部画面](http://127.0.0.1:8765/claude-buddy/design/screens.html)、[decisions.md](decisions.md)、[plan.md](plan.md)、[skill-draft.md](skill-draft.md)。界面以原型为准；原型里「原型控制」那一行不是产品界面。

测试层：L1 单元 · L2 集成（假服务 + 沙盒目录）· L3 界面组件 · L4 端到端（打包好的 App，截基准图）· 真机（hwy 的 Mac 新建用户账户 / My Windows）。

## 产品

ClaudeBuddy 是 Mac 和 Windows 上的桌面 App，只守一条：Claude（桌面版、Claude Code、claude.ai 网页）永远只用同一个固定 IP，绝不漏出真实 IP。出任何故障，结果只能是 Claude 连不上，不能是 Claude 换了别的 IP。

## S 开始（第一次打开）

| 编号 | 要求 | 测试 |
|---|---|---|
| S-01 | 还没配好时，「保护」页显示「开始」：一句「把这段话粘给 Codex 等其他 AI」（ⓘ：配好之前别用 Claude）、一段提示词、「复制」 | L3、L4 |
| S-02 | 提示词：把 `~/.claudebuddy/skill` 链接进 AI 的 skill 目录（Codex、Claude Code 各写路径），按这个 skill 配好 ClaudeBuddy；末尾附 `https://github.com/hhwyt/claude-buddy`。文案来自签名配置，不发版也能改 | L1、L3 |
| S-03 | 复制后按钮变成「再复制一次」，下面显示「等 AI 配好…」；App 每 3 秒查一次，配好了自动跑检测，通过后进保护页并发系统通知 | L2、L3、真机 |
| S-04 | 第一次启动把 skill 写到 `~/.claudebuddy/skill/`，升级时覆盖 | L2 |

## P 保护

| 编号 | 要求 | 测试 |
|---|---|---|
| P-01 | 雷达（三圈细线、十字线、一直转的扫描线，检测时转得更快）+ 状态词 LOCKED / WARNING / BLOCKED | L3、L4 |
| P-02 | 出问题时一句大白话 + 一键修复 +「交给 AI 修复」；被拦截时标题「已拦截」 | L3、L4 |
| P-03 | 一排指标：IP、已锁定时长、延迟、纯净度，等宽字体；下面剩余天数和续费 | L3 |
| P-04 | 线路 IP 会变时直接说「30 天换了 N 个 IP」，已锁定时长显示「—」 | L1、L3 |
| P-05 | 软提示条可关：IP 会变或机房 IP 时引导买静态住宅 IP；刚买完建议打开自动续费；点了跳商城对应卡片，卡片闪两下 | L3、L4 |
| P-06 | 侧栏「保护」右边的小圆点跟着状态变色 | L3 |

## T 工具

| 编号 | 要求 | 测试 |
|---|---|---|
| T-01 | 两个 Tab：Claude 环境检测（默认）、IP 纯净度检测（可查别的 IP） | L3、L4 |
| T-02 | 15 项检测：直连出口、Cloudflare 出口、Claude 出口、Clash Party、Claude 代理组、时区、浏览器时区、近 30 天 IP、WebRTC、DNS、DNS 模式、时钟、浏览器语言、系统语言、claude.ai；每项有 ⓘ | L1、L2、L3 |
| T-03 | Cloudflare 和 Claude 出口必须等于锁定 IP；近 30 天 IP：1 个通过，2–6 个有风险，7 个以上异常 | L1 |
| T-04 | 有异常时「交给 AI 修复」：弹窗显示修复说明 +「复制」。说明只写通用做法，不带任何个人环境；要管理员密码的命令让用户自己运行 | L1、L3 |

## W 封号权重

| 编号 | 要求 | 测试 |
|---|---|---|
| W-01 | 三行：1 IP 稳定（最长权重条）、2 支付、3 其他（时区、语言、DNS、WebRTC，灰色）；每行一句话，细节在 ⓘ | L3、L4 |
| W-02 | IP 一行显示当前 IP 锁定了多久；IP 在变或漂移时红字并给「买静态住宅 IP」；支付一行跳 Claude 会员；其他一行跳「工具」 | L3 |

## M 商城

| 编号 | 要求 | 测试 |
|---|---|---|
| M-01 | 顶上一行「微信 / 支付宝付款，付完自动发货」；三张卡并排：静态住宅 IP（标签「防 Claude 封号」「黄金金同款」）、Claude KYC（标签「新」）、Claude 会员；不写价格 | L3、L4 |
| M-02 | 点卡片在右侧浏览器打开 shop.humanslive.ai 对应页，链接带 `utm_source=claudebuddy` 和版本号；链接来自签名配置 | L1、L2 |
| M-03 | 侧栏「商城」右上角小字 KYC，悬停显示三样商品 | L3 |

## C 社群

| 编号 | 要求 | 测试 |
|---|---|---|
| C-01 | 和 CodexBuddy 同一份微信码、小红书码和文案；在线显示签名配置里最新的码，断网显示上次的，从没取到显示 App 自带的 | L2、L3 |
| C-02 | 从「去社群咨询」进来时，顶上显示「✓ 检测结果已复制，加微信后粘贴发给我们」 | L3 |

## E 设置

| 编号 | 要求 | 测试 |
|---|---|---|
| E-01 | 守卫：状态、锁定 IP、时区检查（默认开）、防直连、拦截记录 | L3 |
| E-02 | 通用：开机自启、AI skill（复制安装提示词）、自动续费、Clash（重写规则）、账号（登录 / 退出） | L3 |
| E-03 | 关于：版本和检查更新、导出日志（不含密码）、一键还原 | L3 |

## G 守卫

| 编号 | 要求 | 测试 |
|---|---|---|
| G-01 | 后台常驻（Mac LaunchAgent，Windows 计划任务），ClaudeBuddy 窗口关了也在；没有单独开关，只能一键还原卸掉 | L2、真机 |
| G-02 | 每 30 秒核对出口（claude.ai/cdn-cgi/trace，ipify 备用），和锁定 IP 不一致就关掉 Claude 并阻止它再启动，发系统通知，记拦截记录 | L1、L2、真机 |
| G-03 | 后台核对查不到 IP 时不关 Claude；Claude 启动时查不到 IP 就不让启动 | L1、L2 |
| G-04 | 时区检查开着时，系统时区和锁定 IP 所在地不一致就不让 Claude 启动 | L1、L2、真机 |
| G-05 | Claude 启动前自动查一次纯净度 | L2 |
| G-06 | 近 30 天每个出口 IP 都记下来 | L1 |

## X 防直连

| 编号 | 要求 | 测试 |
|---|---|---|
| X-01 | 用 claude-no-ban-made-easy 的 netguard：Mac 用 LuLu 按 Anthropic 签名（Team ID Q6L2SF6YDW）放行本机和 198.18.0.0/15，其余拦；Windows 用系统防火墙，每分钟同步 | L2、真机 |
| X-02 | 退出 Clash Party 后，Claude 连不上，其他程序照常上网 | 真机 |
| X-03 | Claude 被守卫关掉之前也发不出一个包（真机抓包证明） | 真机 |

## F 一键修复

| 编号 | 要求 | 测试 |
|---|---|---|
| F-01 | 能修：打开 Clash Party、切回住宅节点、修 DNS（关掉自动设置系统 DNS）、改时区（系统密码框）、打开防直连 | L2、L3 |
| F-02 | 改 Clash 前先关 Claude，改完核对通过再放行；不重启 Clash Party，要重启时先问用户 | L2、真机 |

## L 命令行 claude-buddy 和 skill

| 编号 | 要求 | 测试 |
|---|---|---|
| L-01 | `claude-buddy status / setup / check / fix / renew / sync / restore`，和界面用同一套代码；输出是一张表，最后一行写结论 | L1、L2 |
| L-02 | 密码、令牌、订阅链接由 `claude-buddy` 弹本机输入框让用户填，不出现在命令参数、输出和 AI 对话里 | L2 |
| L-03 | `claude-buddy setup` 能从任何一步断开后接着做 | L2 |
| L-04 | skill 按 skill-draft.md：固定 IP 三种来源（HumansLive 订单 / 自己的固定 IP / 推荐去买）；ClaudeBuddy 不带 Clash Party，skill 写清从官方 GitHub 装；配好前不开 Claude；执行者是 Claude 时先停下请用户换别的 AI | L2、真机 |
| L-05 | 真机：新建的 macOS 用户账户里只装 ClaudeBuddy，把提示词粘给 Codex，从头配到保护中，ippure.com/claude 通过（截图） | 真机 |
| L-06 | 验收用的 fake Claude App：`claude-buddy fake-claude start / stop / status`。它是系统 curl 的副本，放在 `~/.claudebuddy/fake-claude`，名字叫 claude（Windows 上 claude.exe），每 10 秒请求一次 claude.ai/cdn-cgi/trace 并记下出口；守卫把它当 Claude 管，Windows 防直连给它加规则，一键还原会关掉并删掉它。默认走 Clash 端口；`--direct` 直接连，只有防直连规则已经盖到它时才允许（Mac 不允许） | L1、L2、真机 |

## U 更新和升级

| 编号 | 要求 | 测试 |
|---|---|---|
| U-01 | 版本号「年.月.第几版」；版本由签名远程配置决定 | L1 |
| U-02 | 普通更新：侧栏底部小橙点「有新版本」，不弹窗；点它或「检查更新」打开更新弹窗（改了什么 + 稍后 / 立即更新 → 下载 → 重启） | L3、L4 |
| U-03 | 强制升级只拦 ClaudeBuddy 界面，Claude 照常能用，守卫照常工作 | L2、L4、真机 |
| U-04 | 只下载变化的部分，失败从断的地方接着下；下载失败显示原因、「去社群咨询」「本次先跳过」「重试」，真实原因写日志 | L1、L2、L3 |
| U-05 | 发版前先问普通还是强制（release skill） | — |

## N 联网 · H 帮助和报错 · B 右侧浏览器

| 编号 | 要求 | 测试 |
|---|---|---|
| N-01 | 必须联网才能用；断网弹窗只有「去社群咨询」「重试」 | L2、L3、L4 |
| H-01 | 出错的地方都有灰色「去社群咨询」：先复制检测结果和日志（密钥打码），再跳社群；拦界面的弹窗先收起，离开社群再放回来 | L1、L3 |
| H-02 | 报错是白底卡片、红色 ✕，停 8 秒，带「去社群咨询」，文字用大白话 | L3 |
| B-01 | 右侧浏览器只做右侧面板；只放行 https | L2、L4 |

## V 视觉

| 编号 | 要求 | 测试 |
|---|---|---|
| V-01 | 两套配色跟随系统外观：白天全橙（白底，品牌、按钮、正常状态都用 #d97757，不用绿）；晚上暗色橙（深底 #1b1b1a，橙 #e08a6a）。黄色只表示风险，红色只表示出错 | L3、L4 |
| V-02 | 白色系照 CodexBuddy；IP、时间、分数用等宽字体；不用淡色底 | L4 |
| V-03 | 界面不解释自己；解释放 ⓘ | 评审 |

## Z 安全 · R 还原

| 编号 | 要求 | 测试 |
|---|---|---|
| Z-01 | 令牌、住宅 IP 密码用 AES-256-GCM 加密存；文件 0600、目录 0700 | L1、L2 |
| Z-02 | Electron runAsNode 关；打包版不开 DevTools；本机调试端口只绑 127.0.0.1；CI 只读权限 | L2 |
| R-01 | 一键还原：先确认，删掉 ClaudeBuddy 加的覆写、守卫、netguard、skill 链接；Claude 和 Clash Party 保留 | L2、真机 |

## D 说明文档

| 编号 | 要求 | 测试 |
|---|---|---|
| D-01 | README（中英两份）开头写三种用法：图形界面、命令行 `claude-buddy`、skill；「安装」一节给用户一段提示词，让 AI 按 README「给 AI 看 · 安装」装好 App 和 skill 并配好 | L1 |
| D-02 | 「开发」一节给开发者一段提示词，让 AI 按「给 AI 看 · 开发」clone、装依赖、跑通 lint / 覆盖率 / check:ids、启动开发版；「给 AI 看」写清执行者是 Claude 就停、不碰密钥、管理员和付款由用户点 | L1 |

## 仓库和发布

- `hhwyt/claude-buddy` 先私有，以后公开；README 中英双语；CC BY-NC-SA 4.0，版权人 hhwyt，贡献者签 CLA。
- 私有期间只在 hwy 的 Mac 和 My Windows 上自测，不对外发安装包；公开时发布仓库一起公开。
- 覆盖率 `electron/**`、`ui/**` ≥ 85%，`electron/core/**` ≥ 95%；`npm run check:ids` 保证上面每个编号都有测试。
