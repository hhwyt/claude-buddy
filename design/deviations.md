# 开发中的偏离和自定的小决定

定稿没写到、开发时按保守做法定下的事。每条：决定 / 选了什么 / 为什么。

1. **lint 不再禁 humanslive 字样**：CodexBuddy 的源码扫描禁止出现 humanslive；ClaudeBuddy 的商城、订单、纯净度接口都在 humanslive.ai，定稿也要求商城链接来自签名配置，所以去掉这条，其余（硬编码颜色、渐变、禁用词）照搬，另加「不许出现绿色状态色」。
2. **原型右上角 🛡「本机改动」面板没做**：它不在定稿的编号里（定稿是开发和验收的唯一依据），右上角只留 🌐 右侧浏览器。
3. **Windows 的 cb 是 `cb.cmd`**（skill 草稿写的是 `cb.exe`）：ClaudeBuddy.exe 是窗口程序，直接运行时输出到不了终端；`cb.cmd` 把输出经临时文件转回终端，退出码照传。
4. **TUN 不强制打开**：`cb setup` 只打开系统代理、关掉「自动设置系统 DNS」、给 Claude Code 写 HTTPS_PROXY、装防直连。这几层已经做到代理断了就连不上；强开 TUN 在 Mac 上要额外授权内核，容易让用户卡在 Clash Party 的界面上。检测里 TUN 只作显示。
5. **「交给 AI 修复」的说明里不写锁定 IP 和当前检测值**（T-04「不带任何个人环境」）：只写哪一项不对、期望是什么、用哪条 `cb` 命令；AI 需要时自己运行 `cb status`。
6. **纯净度不达标只发通知，不拦 Claude 启动**：G-05 只要求启动前查一次。
7. **设置 › 账号显示「已登录」，不显示手机号**：登录是在右侧浏览器里做的，App 只能从浏览器的会话判断登没登录，读不到手机号。
8. **自己的固定 IP 可以写网关域名**：这时锁定的是第一次核对到的出口 IP；线路换了出口，守卫照常拦截，用户确认后 `cb sync` 重新锁定。
9. **「近 30 天 IP」只记两种出口**：等于锁定 IP 的，或者当时 Claude 正在运行的。没开 Claude 时偶尔看到的别的出口不算 Claude 用过，避免一次漂移让保护页一个月都是 WARNING。
10. **接管旧 skill 的覆写**：发现 claude-no-ban-made-easy 写的 `residential-ip`、`claude-guard` 覆写时，把它们从 Clash Party 的覆写列表里移掉（它们定义了同名代理，会和 ClaudeBuddy 的冲突）。
11. **Claude 代理组只有两个成员**：`Claude-住宅` 和 `REJECT`。组里选不到别的节点，所以「切回住宅节点」只会在被切到 REJECT 或规则被别人改掉时用到。
12. **纯净度 = 100 − 风险分**（风险分来自 humanslive.ai/api/ip-check）：≥90 极度纯净，≥70 纯净，≥50 一般，其余不纯净；类型取它返回的 residential / business / datacenter / mobile。
13. **时区按 IP 所在州推算**：纯净度接口只给国家和州，美国每个州取它大部分地区用的时区；比较时按当前 UTC 偏移比（温哥华 = 洛杉矶）。
14. **被拦截后只认 30 秒那次核对放行**：守卫因为出口漂移拦了 Claude 之后，Claude 再启动直接关掉，不再等检测；等下一次 30 秒核对看到出口回到锁定 IP 才放行。启动时因为时区不对、查不到 IP 被拦，只拦这一次。
15. **守卫每 0.3 秒看一次进程**：新启动的 Claude 在 0.3 秒内被暂停（Mac 用 SIGSTOP；Windows 没有暂停，靠防直连规则兜底），核对通过再放行。
16. **远程配置地址指向 `hhwyt/claude-buddy-releases`**：这个仓库还没建。在它可以访问之前，App 拿不到签名配置，会一直显示「网络问题」（N-01 必须联网）。真机验收前需要建好它并发布签名配置，见交付说明。
17. **直连出口用 `https://4.ipw.cn` 查**：国内的回显服务，用户自己的规则一般让它直连，只作对照；Claude 的域名一律只经 Clash 的端口查，Clash 没在跑时干脆不查（ClaudeBuddy 自己也不用真实 IP 碰 claude.ai）。
18. **浏览器语言取 Chromium 的首选语言**（和 Claude 桌面版发出去的一致）：中文系统上默认会报「有风险」，修法写在「交给 AI 修复」里。
19. **商城链接**：静态住宅 IP → `/products/us-static-ip-30d`，Claude KYC → `/products/claude-kyc`，Claude 会员 → `/categories/claude`，续费 → 订单里的续费页（没有时 `/me/wallet`），登录 → `/login`。都在签名配置里，不发版也能改。
20. **设置 › 开机自启 指 ClaudeBuddy 窗口本身**：守卫本来就开机启动，和这个开关无关（G-01 守卫没有单独开关）。
21. **一键还原只删 ClaudeBuddy 自己加的**：配置时发现防直连规则、Claude Code 的代理设置已经在（用户自己或别的工具装的），就不动它们，也不记成自己的；还原时只删记成自己的那些。（My Windows 真机发现：那台上本来就有 claude-netguard 和 HTTPS_PROXY，原来的还原会把它们一起删掉。）
22. **这次 My Windows 真机验收用的是测试包，不是正式包**：发布仓库 `claude-buddy-releases` 还没建（hwy 没同意对外发布），正式包拿不到签名配置会一直显示「网络问题」。测试包（`npm run dist:drive`，`ClaudeBuddy-Setup-26.11.1-test.exe`）和正式包只差一点：它认 `CLAUDEBUDDY_REMOTE_URLS`，从本机文件 `C:\Users\hwy\cbtest\remote\config.json` 读签名配置；验签用的还是正式公钥，签名配置文件就是仓库里的那份。Electron fuses 照旧（runAsNode 关）。正式包「从发布仓库取配置」这一段没有在真机上测到。
23. **随包的 claude-netguard.ps1 改了一处 status**：不以管理员运行时看不到 SYSTEM 身份的同步任务，原来会误报「没有自动同步任务」，ClaudeBuddy 在 Windows 上就永远显示「防直连 ✕」。现在没管理员权限时，以安装目录里的脚本副本（只有管理员能写的 `%ProgramData%\claude-netguard`）作为装过的依据。claude-no-ban-made-easy 里的原版有同样的问题，还没改。
24. **fake Claude App 是加上去的，不是替换**（L-06，hwy 11-28 要求「验收期间不要启动 Claude，启动一个 fake 的 Claude App 来模拟」）：守卫照旧管真的 Claude，fake App 只是多一个也会被认成 Claude 的程序。没有做「只管 fake、不管真 Claude」的开关：这种开关忘了关，真 Claude 就没人管了。真机验收时那台电脑上本来就不运行 Claude，效果一样。
25. **fake App 默认走 Clash 端口，`--direct` 有前提**：直接连时，如果 TUN 没开、防直连规则又还没盖到它，请求会带着真实 IP 去 claude.ai。所以 `--direct` 只在 Windows 防直连规则已经盖到 fake App 时才允许；Mac 的防直连按 Anthropic 签名放行，盖不到一个 curl 副本，Mac 上不允许 `--direct`，X-02、X-03 用 fake App 只能在 Windows 上验。
26. **随包的 claude-netguard.ps1 认 fake App**：`~/.claudebuddy/fake-claude/claude.exe` 不用 Anthropic 签名也加规则（只会多拦，不会多放）。已经装着 claude-no-ban-made-easy 原版 netguard 的电脑，要用 ClaudeBuddy 随包的版本重新 install 一次（管理员）才认得它。
27. **Windows 覆盖安装先把旧版复制一份**（My Windows 真机发现：同版本或升级安装中途被杀，旧版已被卸掉、新版没装上）：安装开始时把 `Programs\claude-buddy` 整个复制到旁边的 `claude-buddy.previous`，装完才删。安装失败当场放回去；安装程序被杀，下一次运行任何版本的安装程序都会先把它放回去。放回来的是程序文件，「添加或删除程序」里的条目和开始菜单快捷方式要等下一次装好才回来。
