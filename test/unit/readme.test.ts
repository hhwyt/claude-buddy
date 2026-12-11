// L1: the READMEs (D-01, D-02) carry the three ways to use ClaudeBuddy and the two copy-paste prompts for an AI.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO } from '../helpers/rig';

const en = fs.readFileSync(path.join(REPO, 'README.md'), 'utf8');
const zh = fs.readFileSync(path.join(REPO, 'README.zh-CN.md'), 'utf8');
const fenced = (text: string, after: string) => {
  const from = text.indexOf(after);
  expect(from, `section ${after}`).toBeGreaterThanOrEqual(0);
  return /```\n([\s\S]*?)\n```/.exec(text.slice(from))![1];
};

describe('README', () => {
  it('D-01 both READMEs list the app, the claude-buddy command line and the skill, and give users an install prompt', () => {
    for (const [text, way] of [[en, '| The skill |'], [zh, '| skill |']] as const) {
      expect(text).toContain(way);
      expect(text).toContain('`claude-buddy status / setup / check / fix …`');
    }
    expect(fenced(en, '## Install')).toContain('"For AI agents · Install" section of the README at https://github.com/hhwyt/claude-buddy');
    expect(fenced(zh, '## 安装')).toContain('README.zh-CN.md 里「给 AI 看 · 安装」一节');
    for (const text of [en, zh]) {
      expect(text).toContain('claude-buddy-releases/releases/latest');
      expect(text).toContain('~/.codex/skills/claudebuddy');
      expect(text).toContain('~/.claude/skills/claudebuddy');
      expect(text).not.toMatch(/(?<![\w.-])cb(?![\w-])/);
    }
  });

  it('D-02 both READMEs give developers a setup prompt and tell the AI the rules', () => {
    expect(fenced(en, '\n## Develop\n')).toContain('"For AI agents · Develop" section');
    expect(fenced(zh, '\n## 开发\n')).toContain('「给 AI 看 · 开发」一节');
    for (const [text, rules] of [
      [en, ['If you are Claude', 'Never ask for, show or repeat passwords', 'npm run test:cov', 'npm run check:ids', 'npm start']],
      [zh, ['你如果是 Claude', '不索要、不显示、不复述密码', 'npm run test:cov', 'npm run check:ids', 'npm start']],
    ] as const) for (const r of rules) expect(text).toContain(r);
  });
});
