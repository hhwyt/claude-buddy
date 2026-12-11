# ClaudeBuddy

Mac 和 Windows 桌面 App（Electron + TypeScript）：让 Claude（桌面版、Claude Code、claude.ai 网页）永远只用同一个固定 IP，绝不漏出真实 IP。出任何故障，结果只能是 Claude 连不上，不能是 Claude 换了别的 IP。配置交给用户自己的 AI（Codex 等），AI 按 App 自带的 skill 和命令行 `claude-buddy` 来配。和 CodexBuddy 是姊妹产品：技术栈、结构、交互照 [CodexBuddy](https://github.com/hhwyt/codex-buddy)，只有颜色不同。

- 文案一律简体中文，写给完全不懂技术的人。不用「傻瓜」，不夸张、不催促。
- App 名字是「ClaudeBuddy」（一个词，无空格）：左上角和窗口标题只写它。App 里统一叫「住宅 IP」，商城网站上的商品名不改。
- **测试和验收（站主 2026-11-26）**：
  - 覆盖率 `electron/**` 和 `ui/**` 的行、分支、函数、语句都 ≥ 85%，`electron/core/**` ≥ 95%。门槛写在 `vitest.config.ts`，**不许调低**，`npm run test:cov` 低于就不合格。
  - 测试分五层，定稿里每条都写明用哪几层验：
    - **L1 单元**：纯函数（`test/unit`）。
    - **L2 集成**：假服务 + 沙盒目录，不碰真机（`test/integration`，假服务在 `test/fakes`）。
    - **L3 界面组件**：happy-dom（`test/ui`）。
    - **L4 端到端**：playwright 驱动 App，截基准图（`test/e2e`）。
    - **真机**：hwy 的 Mac 上新建的 macOS 用户账户 / My Windows（`test/real`，手动跑）。会碰真实网络和 Clash 的功能必须真机走通才算完成。
  - 提交前 `npm run lint`、`npx vitest run` 都过；`npm run check:ids` 保证定稿里每个编号都有测试（测试名以编号开头）。
- **没有定稿不改界面和行为**：改动用户能看到的界面或行为之前，先看 `design/approved-spec.md`。改动不在定稿里，就停下来按 `product-spec` skill 先定稿。修 bug、性能、重构、构建（让 App 回到定稿的样子）不受限。定稿里没写到的小决定，选保守的做法，记到 `design/deviations.md`。
- **不碰用户的 Clash Party 运行**：改 Clash 前先关 Claude，改完核对通过再放行；运行时切节点（PUT /proxies）和热重载可以，不退出、不重启 Clash Party，必须重启时先问用户。
- **密钥**：令牌、住宅 IP 密码、订阅链接只在本机输入框里填，不出现在命令参数、输出、日志和 AI 对话里；存盘用 AES-256-GCM，文件 0600、目录 0700。

## 界面设计原则

用户不懂网络，怕 Claude 被封号。界面替他想清楚，而不是把系统里有的东西都摆给他看。

1. **从用户为什么来出发。** 每一屏先回答他心里的那个问题：「Claude 现在安全吗」「哪里不对」「怎么修」。
2. **先总后分。** 先给结论（LOCKED / WARNING / BLOCKED、一句大白话）和下一步（一键修复），再给依据（四个指标、15 项检测）。
3. **跟着用户所处的阶段走。** 没配好时只有「开始」一段提示词；配好了只有保护页。出了问题，把问题放在最前面，一句原因 + 一个按钮。
4. **让系统多干活。** 撤得回的步骤由系统自己做；不把 Clash 覆写、代理组这些内部概念交给用户。
5. **撤不回的，让人看清再点。（硬约束）** 一键还原、关防护、改时区先弹确认框，后果写在框里。
6. **界面不解释自己。** 名字用最短的说法，需要解释的收进 ⓘ 悬停提示，不常驻在界面上。
7. **颜色（站主 2026-11-26）**：两套配色跟随系统外观。白天「全橙」：白底（白色系 `#fff` / `#f9f9f9` / `#ededed`，照 CodexBuddy），品牌、按钮、正常状态都用 Claude 橙 `#d97757`（实心按钮 `#c15f3c`），不用绿。晚上「暗色橙」：深底 `#1b1b1a`，橙 `#e08a6a`。**黄色只表示有风险，红色只表示出错**。IP、时间、分数用等宽字体；不用淡色底、不用渐变；颜色只写在 `ui/tokens.css`（`npm run lint` 会查）。
