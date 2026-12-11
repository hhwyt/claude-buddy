// 一键还原 (R-01): what ClaudeBuddy added, listed in the confirm dialog before anything is removed. Claude and Clash
// Party themselves stay; so do the user's own subscription and settings.

export interface RestoreFacts {
  override: boolean;
  guard: boolean;
  netguard: boolean;
  skillLinks: number;
  claudeCodeProxy: boolean;
  clashAutostart: boolean;
}

export function restorePlan(f: RestoreFacts): string[] {
  return [
    ...(f.override ? ['Clash Party 里 ClaudeBuddy 加的规则和代理组'] : []),
    ...(f.guard ? ['后台守卫'] : []),
    ...(f.netguard ? ['防直连规则（要输入电脑密码）'] : []),
    ...(f.claudeCodeProxy ? ['Claude Code 的代理设置'] : []),
    ...(f.clashAutostart ? ['Clash Party 开机自启'] : []),
    ...(f.skillLinks ? ['AI 里的 ClaudeBuddy skill'] : []),
  ];
}
