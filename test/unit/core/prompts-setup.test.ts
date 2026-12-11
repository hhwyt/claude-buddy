import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { evaluate } from '../../../electron/core/checks';
import { aiFixPrompt, REPO_URL, setupPrompt, skillPaths } from '../../../electron/core/prompts';
import { validateRemote } from '../../../electron/core/remote';
import { firstOpen, setupSteps, type SetupFacts } from '../../../electron/core/setup';
import { healthy, LOCKED } from './facts';

const bundled = validateRemote(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'remote', 'config.json'), 'utf8'))!;

describe('prompts', () => {
  it('S-02 the 开始 prompt links the skill into Codex and Claude Code, ends with the GitHub link, comes from the signed config', () => {
    const mac = setupPrompt(bundled.prompts.setup, 'mac');
    expect(mac).toContain('~/.claudebuddy/skill');
    expect(mac).toContain('~/.codex/skills/claudebuddy');
    expect(mac).toContain('~/.claude/skills/claudebuddy');
    expect(mac.trim().endsWith(REPO_URL)).toBe(true);
    expect(setupPrompt(bundled.prompts.setup, 'win')).toContain('%USERPROFILE%\\.codex\\skills\\claudebuddy');
    expect(setupPrompt('新的文案 {skillDir}', 'mac')).toBe('新的文案 ~/.claudebuddy/skill');
    expect(skillPaths('win').skillDir).toBe('%USERPROFILE%\\.claudebuddy\\skill');
  });

  it('T-04 the fix brief lists what failed in generic words: no IP, no path, no name from this computer', () => {
    const rows = evaluate(healthy({ cloudflare: '198.51.100.77', systemDns: ['114.114.114.114'], direct: '198.51.100.17', systemZone: 'Asia/Shanghai' }), Date.UTC(2026, 10, 26));
    const text = aiFixPrompt(rows, 'mac');
    expect(text).toContain('Cloudflare 出口');
    expect(text).toContain('claude-buddy fix dns');
    expect(text).toContain('把完整命令给我，我自己运行');
    for (const personal of [LOCKED, '198.51.100.77', '198.51.100.17', '/Users/']) expect(text).not.toContain(personal);
    expect(aiFixPrompt(rows, 'win')).toContain('%APPDATA%');
    expect(aiFixPrompt([{ id: 'dns', label: 'DNS', value: '', status: 'bad', tip: '' }], 'mac')).toContain('期望：检测通过');
  });
});

const done: SetupFacts = { os: 'mac', ipBound: true, clashInstalled: true, clashRunning: true, hasProfile: true, rulesInPlace: true, sysProxy: true,
  autoSetDns: false, claudeCodeProxy: true, zoneOk: true, luluReady: true, netguardOk: true, guardInstalled: true, checkPassed: true };

describe('setup', () => {
  it('L-03 every step is derived from what is true now, so a stopped setup resumes at the first open step', () => {
    expect(firstOpen(setupSteps(done))).toBeNull();
    expect(firstOpen(setupSteps({ ...done, ipBound: false }))).toMatchObject({ id: 'ip', next: 'user' });
    expect(firstOpen(setupSteps({ ...done, clashInstalled: false, clashRunning: false }))!.todo).toContain('官方 GitHub');
    expect(firstOpen(setupSteps({ ...done, clashRunning: false }))).toMatchObject({ id: 'clash', next: 'auto' });
    expect(firstOpen(setupSteps({ ...done, hasProfile: false }))!.todo).toContain('claude-buddy setup --import');
    expect(firstOpen(setupSteps({ ...done, rulesInPlace: false }))).toMatchObject({ id: 'rules', next: 'auto' });
    expect(firstOpen(setupSteps({ ...done, autoSetDns: true }))).toMatchObject({ id: 'env', next: 'user' });
    expect(firstOpen(setupSteps({ ...done, claudeCodeProxy: false }))).toMatchObject({ id: 'env', next: 'auto' });
    expect(firstOpen(setupSteps({ ...done, zoneOk: false }))).toMatchObject({ id: 'tz', next: 'auto' });
    expect(firstOpen(setupSteps({ ...done, netguardOk: false, luluReady: false }))).toMatchObject({ id: 'netguard', next: 'user' });
    expect(firstOpen(setupSteps({ ...done, netguardOk: false }))!.todo).toContain('系统密码框');
    expect(firstOpen(setupSteps({ ...done, os: 'win', netguardOk: false }))!.todo).toContain('管理员确认');
    expect(firstOpen(setupSteps({ ...done, guardInstalled: false }))).toMatchObject({ id: 'guard' });
    expect(firstOpen(setupSteps({ ...done, checkPassed: false }))).toMatchObject({ id: 'check' });
    expect(setupSteps(done).every(s => s.todo === '' && s.next === null)).toBe(true);
  });
  it('L-04 the IP step offers the three sources and never buys for the user', () => {
    const todo = firstOpen(setupSteps({ ...done, ipBound: false }))!.todo;
    expect(todo).toContain('--order');
    expect(todo).toContain('--own');
    expect(todo).toContain('商城');
    expect(todo).toContain('不要替用户买');
  });
});
