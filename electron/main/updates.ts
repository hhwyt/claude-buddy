// The signed remote config, version status, normal updates and forced upgrades (U-01..U-04), ported from CodexBuddy.
// A forced upgrade only locks ClaudeBuddy's own window: the background guard never asks for the version (U-03).
import { createHash } from 'node:crypto';
import * as path from 'node:path';
import { buildFromDelta, downloadResumable, parseBlockmap, planDelta } from '../core/delta';
import { loadRemote, type Fetcher } from '../core/remote';
import type { FileSystem, RemoteConfig } from '../core/types';
import { checkUpdate, raiseFloor, requiredUpgrade, shouldPrompt } from '../core/updater';
import type { IpcEvents, StepView, UpgradeRequiredView, VersionStatus } from './ipc-contract';
import type { Store } from './store';

export const RELEASES_REPO = 'hhwyt/claude-buddy-releases';

export interface UpdateDeps {
  fs: FileSystem;
  store: Store;
  version: string;
  os: 'mac' | 'win';
  remoteUrls: string[];
  bundled: RemoteConfig;
  publicKey: string;
  fetchText: Fetcher;
  fetchBytes(url: string): Promise<Uint8Array>;
  fetchRange(url: string, start: number, end: number): Promise<{ data: Uint8Array; total: number }>;
  runInstaller(file: string): Promise<void>;
  emit<E extends 'versionStatus' | 'upgradeRequired' | 'update' | 'step'>(event: E, payload: IpcEvents[E]): void;
  now(): number;
  log(line: string): void;
}

class UpgradeFailure extends Error {}
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function createUpdates(d: UpdateDeps) {
  const { fs, store } = d;
  let remote: RemoteConfig = store.load().lastRemote ?? d.bundled;
  let online = false;
  let versionStatus: VersionStatus = 'checking';
  let refreshing: Promise<RemoteConfig> | null = null;
  let upgradeFailed = false;
  let upgradeSkipped = false;
  let lastUpgradeSent = 'null';
  const floorNow = () => {
    const s = store.load();
    return raiseFloor(store.open(s.minVersionFloor), s.lastRemote?.minVersion);
  };
  const upgradeRequired = (): UpgradeRequiredView | null => {
    if (upgradeSkipped) return null;
    const r = requiredUpgrade(d.version, floorNow(), remote.latest);
    return r && { version: r.version, notes: r.notes, url: d.os === 'mac' ? r.macUrl : r.winUrl };
  };

  function refresh(): Promise<RemoteConfig> {
    refreshing ??= loadRemote(d.remoteUrls, d.fetchText, store.load().lastRemote, d.bundled, d.publicKey).then(r => {
      remote = r.config;
      online = r.source === 'online';
      // Once a fresh signed config has allowed this version, losing the network later does not lock the app
      if (online || versionStatus !== 'allowed') versionStatus = online ? 'allowed' : 'offline';
      if (online) {
        const next = raiseFloor(floorNow(), r.config.minVersion);
        store.update(s => { s.lastRemote = r.config; s.minVersionFloor = next ? store.seal(next) : null; });
        const u = checkUpdate(d.version, r.config);
        if (u.kind === 'new' && shouldPrompt(u.version, store.load().dismissed, d.now())) d.emit('update', { version: u.version, notes: u.notes });
      }
      const u = upgradeRequired();
      if (JSON.stringify(u) !== lastUpgradeSent) { lastUpgradeSent = JSON.stringify(u); d.emit('upgradeRequired', u); }
      d.emit('versionStatus', versionStatus);
      return remote;
    }).finally(() => { refreshing = null; });
    return refreshing;
  }

  const installerName = (version: string) => (d.os === 'mac' ? `ClaudeBuddy-${version}.dmg` : `ClaudeBuddy-Setup-${version}.exe`);
  const installerPath = (version: string) => path.join(store.dir, 'downloads', installerName(version));
  const step = (flow: StepView['flow']) => (e: Omit<StepView, 'flow'>) => d.emit('step', { flow, ...e });

  /** U-04: rebuilt from the running version's installer plus the changed blocks, else a resumable download; always
   *  checked against the SHA-256 in the signed config */
  async function prepare(version: string, url: string, emit: (e: Omit<StepView, 'flow'>) => void): Promise<string> {
    const expected = d.os === 'mac' ? remote.latest.macSha256 : remote.latest.winSha256;
    const release = new URL(url);
    if (!expected || release.protocol !== 'https:' || release.hostname !== 'github.com'
      || !release.pathname.startsWith(`/${RELEASES_REPO}/releases/download/v${version}/`) || !release.pathname.endsWith(d.os === 'mac' ? '.dmg' : '.exe')) {
      throw new UpgradeFailure('更新包的信息不对，请稍后再试。');
    }
    const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
    const file = installerPath(version);
    const cached = fs.readBytes(file);
    if (cached && digest(cached) === expected) return file;
    if (cached) fs.remove(file);
    emit({ id: 'download', state: 'start', text: '0%' });
    let previous = -1;
    const progress = (received: number, total: number) => {
      const percent = total > 0 ? Math.min(100, Math.floor((received / total) * 100)) : 0;
      if (percent === previous) return;
      previous = percent;
      emit({ id: 'download', state: 'start', text: `${percent}%` });
    };
    const range = (start: number, end: number) => d.fetchRange(url, start, end);
    const base = installerPath(d.version);
    const finish = (data: Uint8Array) => {
      fs.writeBytes(file, data);
      emit({ id: 'download', state: 'done', text: '100%' });
      for (const name of fs.list(path.dirname(file))) {
        const other = path.join(path.dirname(file), name);
        if (/^ClaudeBuddy-.*\.(exe|dmg|part)$/.test(name) && other !== file && other !== base) fs.remove(other);
      }
      return file;
    };
    const old = d.version !== version ? fs.readBytes(base) : null;
    if (old) {
      try {
        const oldMap = `https://github.com/${RELEASES_REPO}/releases/download/v${d.version}/${installerName(d.version)}.blockmap`;
        const [a, b] = await Promise.all([d.fetchBytes(oldMap), d.fetchBytes(`${url}.blockmap`)]);
        const data = await buildFromDelta(old, planDelta(parseBlockmap(a), parseBlockmap(b)), range, progress);
        if (digest(data) === expected) { d.log(`upgrade delta ${version}: ok`); return finish(data); }
        d.log(`upgrade delta ${version}: checksum mismatch`);
      } catch (e) { d.log(`upgrade delta ${version} failed: ${errorText(e)}`); }
      previous = -1;
    }
    const part = `${file}.part`;
    try {
      await downloadResumable({
        fetchRange: range, partPath: part, onProgress: progress,
        size: p => fs.readBytes(p)?.length ?? null,
        append: (p, data) => fs.writeBytes(p, new Uint8Array(Buffer.concat([fs.readBytes(p) ?? new Uint8Array(), data]))),
      });
    } catch (e) {
      // U-04: the real reason goes to the log; the dialog says it in plain words
      d.log(`upgrade download ${version} failed: ${errorText(e)}`);
      emit({ id: 'download', state: 'fail', text: '更新包没下载下来' });
      throw new UpgradeFailure('下载到一半断了，网络不稳。可以重试，会接着下载。');
    }
    const data = fs.readBytes(part) ?? new Uint8Array();
    fs.remove(part);
    if (digest(data) !== expected) {
      d.log(`upgrade download ${version}: checksum mismatch (${data.length} bytes)`);
      throw new UpgradeFailure('下载的更新包不完整，请再试一次。');
    }
    return finish(data);
  }

  return {
    refresh,
    remote: () => remote,
    versionStatus: () => versionStatus,
    upgradeRequired,
    /** Whether the window may be used (U-03): a fresh signed config allowed this version */
    allowed: async () => { if (versionStatus === 'checking') await refresh(); return versionStatus === 'allowed' && !upgradeRequired(); },
    async check() { const r = await refresh(); return checkUpdate(d.version, online ? r : null); },
    dismiss(version: string) { store.update(s => { s.dismissed = { version, at: d.now() }; }); },
    async install(): Promise<{ ok: boolean; reason?: string }> {
      await refresh();
      if (!online) return { ok: false, reason: '连不上网，稍后再试' };
      try {
        const file = installerPath(remote.latest.version);
        const had = fs.exists(file);
        await prepare(remote.latest.version, d.os === 'mac' ? remote.latest.macUrl : remote.latest.winUrl, step('update'));
        if (had) await d.runInstaller(file);
        return { ok: true };
      } catch (e) {
        d.log(`update ${remote.latest.version} failed: ${errorText(e)}`);
        return { ok: false, reason: e instanceof UpgradeFailure ? e.message : '更新包没下载下来，请检查网络后重试。' };
      }
    },
    async upgrade(): Promise<{ ok: boolean; reason?: string }> {
      await refresh();
      if (!online) { upgradeFailed = true; return { ok: false, reason: '连不上网，请检查网络后重试。' }; }
      const u = upgradeRequired();
      if (!u) return { ok: false, reason: '当前版本不用升级。' };
      try {
        await d.runInstaller(await prepare(u.version, u.url, step('upgrade')));
        return { ok: true };
      } catch (e) {
        d.log(`upgrade ${u.version} failed: ${errorText(e)}`);
        upgradeFailed = true;
        return { ok: false, reason: e instanceof UpgradeFailure ? e.message : '安装程序没能打开，请再试一次。' };
      }
    },
    /** U-04: after a real failure, this run goes on without the upgrade; the next start asks again */
    skip(): { ok: boolean; reason?: string } {
      if (!upgradeFailed) return { ok: false, reason: '先点立即升级' };
      upgradeSkipped = true;
      lastUpgradeSent = 'null';
      d.emit('upgradeRequired', null);
      return { ok: true };
    },
  };
}

export type Updates = ReturnType<typeof createUpdates>;
