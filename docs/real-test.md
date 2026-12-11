# 真机验收步骤

在一台和日常环境隔开的 Mac 上做（见交付说明里的「测试环境」）。每一步的结果和截图由 `test/real/mac.spec.ts` 写到 `test/real/out/`。

## 准备（hwy 做）

1. 测试环境里装好：ClaudeBuddy（`release/ClaudeBuddy-26.11.1.dmg`）、Claude 桌面版、Codex（登录你的 ChatGPT 账号）。
2. 准备一个固定 IP：HumansLive 订单的订单号和「API 令牌」，或者自己的 `host:port:用户名:密码`；以及你自己的 Clash 订阅链接。这些只在 `claude-buddy` 弹出的本机输入框里填，不发给 AI。

## 第 1 步：AI 从头配（L-05）

1. 打开 ClaudeBuddy，「保护」页显示「开始」。点「复制」，粘给 Codex。
2. Codex 按 skill 一步步做，停下来问你的地方照它说的做：选 IP 来源、在输入框里填令牌 / 订阅、输电脑密码、按 LuLu 向导点允许、同意重开 Clash Party。
3. 配好后 ClaudeBuddy 自己进「保护」页并弹通知。用 Safari 打开 https://ippure.com/claude，截图。

## 第 2 步：跑真机测试

验收全程不启动真的 Claude，用 fake Claude App 代替（L-06）：`claude-buddy fake-claude start` 启动，`claude-buddy fake-claude status` 看它最近一次的出口，`claude-buddy fake-claude stop` 关掉。守卫把它当 Claude 管（漂移时关掉它、时区不对时不让它跑）。验防直连（X-02、X-03）用 `claude-buddy fake-claude start --direct`：只在 Windows 上、防直连规则已经盖到 `%USERPROFILE%\.claudebuddy\fake-claude\claude.exe` 时才允许。

```bash
cd ~/dev/claude-buddy && CLAUDEBUDDY_REAL=1 npx playwright test -c playwright.real.config.ts
```

依次验证：防直连规则在（X-01）；退出 Clash Party 后 Claude 连不上、别的程序照常上网（X-02）；出口漂移时守卫 30 秒内关掉 Claude、再开也被关、关之前没有一条 Claude 连接走别的出口（X-03、G-02）；时区改成上海时 Claude 打不开（G-04，会弹两次电脑密码框）；守卫被杀后自己回来（G-01）；修 Clash 时先关 Claude、不重启 Clash Party（F-02）；一键还原（R-01，最后跑）。

## 第 3 步：强制升级（U-03）

发一个 `minVersion` 更高的签名配置：ClaudeBuddy 窗口被拦，Claude 照常能用，守卫照常拦截；下载失败时能「本次先跳过」。

## Windows（My Windows）

同样做第 1、2 步里的 X-02、X-03（`test/real` 里 Windows 部分在 Mac 跑通后补），并在 Windows 上跑一遍 `npm run test:e2e` 生成 Windows 的基准图。
