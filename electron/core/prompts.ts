// The two prompts (S-02, T-04). The 「开始」 prompt comes from the signed remote config (it can change without a
// release); the 「交给 AI 修复」 prompt is built from the rows that failed, in generic words only: no IP, path, account
// or name from this computer goes into it (T-04).
import type { CheckRow } from './types';

export const REPO_URL = 'https://github.com/hhwyt/claude-buddy';

export interface SkillPaths { skillDir: string; codexSkills: string; claudeSkills: string }

/** Where the skill lives and where the AIs look for skills, written the way the user's shell understands them */
export function skillPaths(os: 'mac' | 'win'): SkillPaths {
  return os === 'mac'
    ? { skillDir: '~/.claudebuddy/skill', codexSkills: '~/.codex/skills/claudebuddy', claudeSkills: '~/.claude/skills/claudebuddy' }
    : { skillDir: '%USERPROFILE%\\.claudebuddy\\skill', codexSkills: '%USERPROFILE%\\.codex\\skills\\claudebuddy', claudeSkills: '%USERPROFILE%\\.claude\\skills\\claudebuddy' };
}

/** S-02: the template with its placeholders filled in */
export function setupPrompt(template: string, os: 'mac' | 'win'): string {
  const p = skillPaths(os);
  return template.replace(/\{skillDir\}/g, p.skillDir).replace(/\{codexSkills\}/g, p.codexSkills)
    .replace(/\{claudeSkills\}/g, p.claudeSkills).replace(/\{repo\}/g, REPO_URL);
}

/** T-04: the fix brief for the user's own AI */
export function aiFixPrompt(rows: CheckRow[], os: 'mac' | 'win'): string {
  const failed = rows.filter(r => r.status === 'bad' || r.status === 'risk');
  const list = failed.map((r, i) => `${i + 1}. ${r.label}\n   ${r.aiHint ?? '期望：检测通过'}`).join('\n');
  const settings = os === 'mac' ? '~/Library/Application Support/mihomo-party/config.yaml' : '%APPDATA%\\mihomo-party\\config.yaml';
  const dnsCheck = os === 'mac' ? 'scutil --dns' : 'Get-DnsClientServerAddress';
  return `请帮我修复 ClaudeBuddy 检测出的问题，修完后验证。一步一步来，每改一处先说要改什么、为什么。
如果你还没装 ClaudeBuddy 的 skill，先按 ${REPO_URL} 的说明装上；用 ClaudeBuddy 自带的命令行 claude-buddy 操作。

环境：${os === 'mac' ? 'macOS' : 'Windows'} · Clash Party · Claude 桌面版和 Claude Code
目标：Claude 只通过锁定的固定 IP 出口（claude-buddy status 里能看到）；出任何故障，结果只能是连不上，不能换成别的 IP

问题
${list}

规则
- 动 Clash 之前，先退出 Claude 桌面版和 Claude Code，确认没有残留进程（claude-buddy fix 会自己做）
- 不要关闭 Clash Party、TUN、系统代理，一秒都不行；需要绕开代理时只对单个请求绕
- 不要退出或重启 Clash Party，要做时先问我，并说清会断网几秒；运行时切节点（PUT /proxies）可以
- 改规则、代理组、DNS 在 Clash Party 的覆写里改，不改订阅本身
- Clash Party 自己的设置（${settings}）在应用开着时改会被覆盖，只能退出后改
- 要管理员密码的系统设置（系统 DNS、时区、时钟、防火墙）不要替我输密码，把完整命令给我，我自己运行
- 改文件前先备份
- 不要为了消除报错去关 ClaudeBuddy 的守卫，也不要缓存检测结果
- 不要给检测网站（如 ippure.com）加任何分流规则
- 不要读取、打印或上传住宅代理的账号密码

验证
- claude-buddy check 全部通过
- 查 DNS：${dnsCheck} 里的解析服务器不能有国内的（如 223.5.5.5、114.114.114.114）
- 用浏览器打开 https://ippure.com/claude：住宅 IP，WebRTC 和 DNS 都没有泄露（命令行结果不能代替这一步）
- 回到 ClaudeBuddy「工具」点「重新检测」，全部通过；之后再打开 Claude`;
}
