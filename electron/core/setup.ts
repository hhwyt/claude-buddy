// `claude-buddy setup` (L-03, L-04): the first-time steps, each one derived from what is true on the computer right now, so a
// run that stopped anywhere (a closed terminal, a refused password box, a restarted AI) picks up at the first step
// that is not done. Pure: main/engine.ts gathers the facts and does the automatic parts.

export type StepId = 'ip' | 'clash' | 'rules' | 'env' | 'tz' | 'netguard' | 'guard' | 'check';

export interface SetupFacts {
  os: 'mac' | 'win';
  ipBound: boolean;
  clashInstalled: boolean;
  clashRunning: boolean;
  hasProfile: boolean;
  /** Our override is registered and the running core has the Claude group on the locked IP */
  rulesInPlace: boolean;
  sysProxy: boolean;
  autoSetDns: boolean;
  claudeCodeProxy: boolean;
  /** System time zone matches the locked IP's (true when the zone is not known yet) */
  zoneOk: boolean;
  /** Mac: LuLu 4+ installed and its network extension active; Windows: always true */
  luluReady: boolean;
  netguardOk: boolean;
  guardInstalled: boolean;
  checkPassed: boolean;
}

export interface Step {
  id: StepId;
  title: string;
  done: boolean;
  /** What happens next when not done: 'auto' = claude-buddy does it now; 'user' = the AI has to ask the user or do something */
  next: 'auto' | 'user' | null;
  /** Instruction for the AI, '' when done */
  todo: string;
}

export function setupSteps(f: SetupFacts): Step[] {
  const step = (id: StepId, title: string, done: boolean, next: 'auto' | 'user', todo: string): Step =>
    ({ id, title, done, next: done ? null : next, todo: done ? '' : todo });
  const clashTodo = !f.clashInstalled
    ? 'Clash Party 没装：按 skill「第一次配置」第 2 步，只从官方 GitHub 发布页下载安装，安装时让用户自己输系统密码，装好后再运行 claude-buddy setup'
    : !f.clashRunning ? '打开 Clash Party（claude-buddy 会自己打开）'
      : '没有可用的订阅：先问用户有没有自己的订阅，有就运行 claude-buddy setup --import，claude-buddy 会弹本机输入框让用户填';
  const envNeedsRestart = !f.sysProxy || f.autoSetDns;
  return [
    step('ip', '固定 IP', f.ipBound, 'user',
      '还没有锁定 IP。问用户 IP 从哪来：① 在 HumansLive 买过：运行 claude-buddy setup --order（claude-buddy 弹本机输入框，让用户填订单号和发货内容里的「API 令牌」；老订单用 --account 或 --guest）② 用自己的固定 IP：运行 claude-buddy setup --own（弹输入框填 host:port:用户名:密码）③ 都没有：推荐 ClaudeBuddy「商城 › 静态住宅 IP」，由用户自己决定，不要替用户买'),
    step('clash', 'Clash Party', f.clashInstalled && f.clashRunning && f.hasProfile, f.clashInstalled && !f.clashRunning ? 'auto' : 'user', clashTodo),
    step('rules', '住宅链路', f.rulesInPlace, 'auto', '写入 ClaudeBuddy 的覆写：Claude 的域名只走锁定 IP，住宅断了就拒绝（claude-buddy 会先关 Claude，再热重载，不重启 Clash Party）'),
    step('env', '系统代理和 DNS', !envNeedsRestart && f.claudeCodeProxy, envNeedsRestart ? 'user' : 'auto',
      envNeedsRestart
        ? '要打开 Clash Party 的系统代理、关掉「自动设置系统 DNS」，这要退出再打开 Clash Party（断网几秒）。先问用户，同意后运行 claude-buddy setup --restart-clash'
        : '让 Claude Code 也走本机代理（claude-buddy 会写 ~/.claude/settings.json 的 HTTPS_PROXY）'),
    step('tz', '时区', f.zoneOk, 'auto', '把系统时区改成锁定 IP 所在地（claude-buddy 会弹系统密码框，请用户输入）'),
    step('netguard', '防直连', f.netguardOk, f.luluReady ? 'auto' : 'user',
      f.luluReady
        ? (f.os === 'mac' ? '装防直连规则（claude-buddy 会弹系统密码框，请用户输入）' : '装防直连规则（claude-buddy 会弹管理员确认，请用户点「是」）')
        : '先装 LuLu 4：按 skill「第一次配置」第 4 步，只从官方 GitHub 发布页下载，装好后请用户按 LuLu 的向导允许它的网络扩展，再运行 claude-buddy setup'),
    step('guard', '后台守卫', f.guardInstalled, 'auto', '装后台守卫（窗口关了也在）'),
    step('check', '检查', f.checkPassed, 'auto', '运行检测；没通过的按 claude-buddy fix 修'),
  ];
}

export const firstOpen = (steps: Step[]): Step | null => steps.find(s => !s.done) ?? null;
