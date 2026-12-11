// `claude-buddy` (L-01, L-02, L-03): the command line an AI uses to set up and look after ClaudeBuddy. Same engine as the App.
// Output is a table for the AI to read with the conclusion on the last line. Passwords, tokens and subscription links
// are never arguments: claude-buddy asks for them in a local input box (L-02).
import { displayWidth } from '../core/table';
import type { Engine } from '../main/engine';
import type { FixKind } from '../core/types';

export const USAGE = `用法：
  claude-buddy status                   一张表：锁定 IP、到期、Clash Party、各项配置、守卫、最近一次检测
  claude-buddy setup                    第一次配置，自己往下走，停在需要用户做的地方
         --order | --account | --guest  用 HumansLive 订单绑定（本机输入框里填）
         --own                          用自己的固定 IP（本机输入框里填 host:port:用户名:密码）
         --import                       导入用户自己的订阅链接（本机输入框里填）
         --restart-clash                退出再打开 Clash Party（先问过用户才用）
  claude-buddy check                    跑一遍环境检测（和 App「工具」页一样）
  claude-buddy fix [clash|node|dns|tz|netguard]  修一项；不带参数列出能修的
  claude-buddy renew                    打开续费页（用户自己付）
  claude-buddy sync                     续费或换 IP 后，把新 IP 写进 Clash Party
  claude-buddy restore                  删掉 ClaudeBuddy 加的规则和守卫，Claude 和 Clash Party 保留
  claude-buddy fake-claude start|stop|status  验收用的 fake Claude App（系统 curl 的副本，名字叫 claude，每 10 秒请求一次 claude.ai），代替真 Claude
         --direct                       start 时直接连（像桌面版，靠 TUN 和防直连）；默认走 Clash 端口（像 Claude Code）`;

const FIXES: Record<FixKind, string> = {
  clash: '打开 Clash Party', node: '把 Claude 代理组切回住宅节点（必要时重写规则）', dns: '关掉 Clash Party 的「自动设置系统 DNS」（要退出再打开 Clash Party，先问用户）',
  tz: '把系统时区改成锁定 IP 所在地（弹系统密码框）', netguard: '打开防直连（弹系统密码框）',
};

export interface CliIo { out(text: string): void; openUrl(url: string): Promise<void> }

/** Runs one command; the exit code: 0 done, 1 failed or not passing, 2 usage */
export async function runCli(argv: string[], engine: Engine, io: CliIo): Promise<number> {
  const [cmd, ...rest] = argv;
  const flag = (f: string) => rest.includes(f);
  const lines = (r: { ok: boolean; lines: string[]; reason?: string }, conclusion?: string) => {
    io.out([...r.lines, '', `结论：${conclusion ?? (r.ok ? '完成' : r.reason ?? '没做成')}`].join('\n'));
    return r.ok ? 0 : 1;
  };
  switch (cmd) {
    case 'status': { const s = await engine.status(); io.out(s.text); return s.configured ? 0 : 1; }
    case 'check': {
      const r = await engine.check();
      io.out(engine.checkTable(r.rows));
      return r.rows.some(x => x.status === 'bad') ? 1 : 0;
    }
    case 'setup': {
      const bind = flag('--order') ? 'token' : flag('--account') ? 'account' : flag('--guest') ? 'guest' : flag('--own') ? 'own' : undefined;
      const r = await engine.setup({ bind, importSub: flag('--import'), restartClash: flag('--restart-clash') });
      const steps = r.steps.map(s => [s.title, s.done ? '✓' : '✕'] as [string, string]);
      const width = Math.max(...steps.map(s => displayWidth(s[0])));
      io.out([...r.lines, '', ...steps.map(([k, v]) => `${k}${' '.repeat(width - displayWidth(k))}  ${v}`), '',
        `结论：${r.ok ? (r.steps.every(s => s.done) ? '全部配好了，可以告诉用户打开 Claude。' : '停在需要用户的一步，按上面「下一步」做。') : r.reason}`].join('\n'));
      return r.ok ? 0 : 1;
    }
    case 'fix': {
      const kind = rest[0] as FixKind | undefined;
      if (!kind) {
        io.out([...Object.entries(FIXES).map(([k, v]) => `claude-buddy fix ${k.padEnd(9)} ${v}`), '', '结论：选一项运行'].join('\n'));
        return 0;
      }
      if (!(kind in FIXES)) { io.out(USAGE); return 2; }
      if (kind === 'dns' && !flag('--yes')) {
        io.out('这一步要退出再打开 Clash Party，会断网几秒。\n\n结论：先问用户，同意后运行 claude-buddy fix dns --yes');
        return 1;
      }
      return lines(await engine.fix(kind));
    }
    case 'renew': {
      const url = engine.renewUrl();
      if (!url) { io.out('还没有绑定 HumansLive 订单，没有续费页。\n\n结论：自己的固定 IP 到自己买的地方续费'); return 1; }
      await io.openUrl(url);
      io.out(`已打开续费页（用户自己付）。续完运行 claude-buddy sync。\n\n结论：等用户付完`);
      return 0;
    }
    case 'sync': return lines(await engine.sync());
    case 'restore': return lines(await engine.restore(), '已还原');
    case 'fake-claude': {
      const sub = rest[0];
      if (sub !== 'start' && sub !== 'stop' && sub !== 'status') { io.out(USAGE); return 2; }
      return lines(await engine.fakeClaude(sub, { direct: flag('--direct') }));
    }
    default: io.out(USAGE); return 2;
  }
}
