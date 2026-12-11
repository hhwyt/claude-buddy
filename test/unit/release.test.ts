// L1: releasing (U-05): the release skill asks 普通 or 强制 first; only a forced release raises minVersion.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { releaseMetadata } from '../../scripts/publish-release.mjs';
import { REPO } from '../helpers/rig';

describe('release', () => {
  it('U-05 the release skill asks 普通还是强制 before anything is published, and defaults to 普通', () => {
    const skill = fs.readFileSync(path.join(REPO, '.claude', 'skills', 'release', 'SKILL.md'), 'utf8');
    expect(skill).toContain('第一步：问清楚，再动手');
    expect(skill).toContain('普通还是强制');
    expect(skill).toContain('站主没明说「强制」就按普通发布');
    expect(skill).toContain('不要在站主没确认普通还是强制时发布');
  });

  it('U-05 a normal release only raises latest; a forced one raises minVersion to the same version', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-rel-'));
    try {
      fs.writeFileSync(path.join(dir, 'ClaudeBuddy-26.11.2.dmg'), 'mac');
      fs.writeFileSync(path.join(dir, 'ClaudeBuddy-Setup-26.11.2.exe'), 'win');
      const config = JSON.parse(fs.readFileSync(path.join(REPO, 'remote', 'config.json'), 'utf8'));
      const normal = releaseMetadata(config, '26.11.2', dir);
      expect(normal.latest.version).toBe('26.11.2');
      expect(normal.minVersion).toBe(config.minVersion);
      expect(normal.latest.macUrl).toContain('hhwyt/claude-buddy-releases/releases/download/v26.11.2/ClaudeBuddy-26.11.2.dmg');
      expect(releaseMetadata(config, '26.11.2', dir, { force: true }).minVersion).toBe('26.11.2');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  it('Windows install over an old version: the old one is copied aside first and put back when the install fails or is cut off', () => {
    const nsh = fs.readFileSync(path.join(REPO, 'build', 'installer.nsh'), 'utf8');
    // electron-builder picks build/installer.nsh up by name; the test build uses the same nsis settings
    expect(require(path.join(REPO, 'build', 'drive.config.cjs')).nsis.include).toBeUndefined();
    const init = /!macro customInit([\s\S]*?)!macroend/.exec(nsh)![1];
    // a copy left by a killed installer comes back before anything else, then the version in use is copied aside
    expect(init.indexOf('Rename "${CB_PREVIOUS}" "$INSTDIR"')).toBeLessThan(init.indexOf('CopyFiles /SILENT "$INSTDIR\\*.*" "${CB_PREVIOUS}"'));
    expect(init).toContain('${AndIfNot} ${FileExists} "$INSTDIR\\ClaudeBuddy.exe"');
    expect(/!macro customInstall\s+RMDir \/r "\$\{CB_PREVIOUS\}"\s+!macroend/.test(nsh)).toBe(true);
    expect(/Function \.onInstFailed[\s\S]*Rename "\$\{CB_PREVIOUS\}" "\$INSTDIR"[\s\S]*FunctionEnd/.test(nsh)).toBe(true);
    expect(nsh).toContain('!define CB_PREVIOUS "$INSTDIR.previous"');
  });
});
