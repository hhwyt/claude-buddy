// L1 / L2: the right-side browser controller, IPC registration and hardening, with Electron mocked.
import { describe, expect, it, vi } from 'vitest';

const handlers = new Map<string, (e: unknown, a: unknown) => Promise<unknown>>();
const sent: unknown[] = [];
vi.mock('electron', () => ({
  ipcMain: { removeHandler: (c: string) => handlers.delete(c), handle: (c: string, fn: (e: unknown, a: unknown) => Promise<unknown>) => handlers.set(c, fn) },
  BrowserWindow: class {}, WebContentsView: class {}, screen: {},
}));

const { createRightBrowser, isHttpsUrl, pageUrlAllowed, panelBounds, widenBy, PANEL_WIDTH } = await import('../../electron/main/browser');
const { fallbackReason, registerIpc, sendEvent } = await import('../../electron/main/ipc');
const { debugSwitchesIn, debuggable } = await import('../../electron/main/hardening');

function fakeHost(width = 1000, screenWidth = 1800) {
  const calls: string[] = [];
  const navs: (() => void)[] = [];
  const resizes: (() => void)[] = [];
  let content = { width, height: 680 };
  let url = '';
  return {
    calls, navigate: (u: string) => { url = u; navs.forEach(f => f()); }, resize: () => resizes.forEach(f => f()),
    host: {
      load: async (u: string) => { calls.push(`load ${u}`); url = u; if (u.includes('fail')) throw new Error('aborted'); },
      currentUrl: () => url, canGoBack: () => url.includes('second'), goBack: () => calls.push('back'), reload: () => calls.push('reload'),
      setBounds: (b: unknown) => calls.push(`bounds ${JSON.stringify(b)}`), contentSize: () => content,
      setContentWidth: (w: number) => { calls.push(`width ${w}`); content = { ...content, width: w }; }, screenWidth: () => screenWidth,
      onNavigate: (cb: () => void) => navs.push(cb), onResize: (cb: () => void) => resizes.push(cb), destroy: () => calls.push('destroy'),
    },
  };
}

describe('right-side browser', () => {
  it('B-01 only a right-side panel; the window widens by up to 480px when the screen has room; only https', async () => {
    const f = fakeHost();
    const states: unknown[] = [];
    const rb = createRightBrowser(() => f.host, s => states.push(s));
    await rb.open('http://shop.humanslive.ai/');
    expect(f.calls).toEqual([]);
    await rb.open('https://shop.humanslive.ai/products/claude-kyc');
    expect(f.calls).toContain(`width ${1000 + PANEL_WIDTH}`);
    expect(rb.state()).toMatchObject({ open: true, width: PANEL_WIDTH, url: 'https://shop.humanslive.ai/products/claude-kyc' });
    f.navigate('https://shop.humanslive.ai/second');
    expect(rb.state().canGoBack).toBe(true);
    rb.back(); rb.reload(); f.resize();
    expect(f.calls).toEqual(expect.arrayContaining(['back', 'reload']));
    await rb.open('https://shop.humanslive.ai/fail');
    rb.close();
    expect(f.calls.slice(-2)).toEqual([`width 1000`, 'destroy']);
    expect(rb.state()).toMatchObject({ open: false, width: 0 });
    rb.close(); rb.back(); rb.reload();
    await rb.showLast();
    expect(rb.state().url).toBe('https://shop.humanslive.ai/fail');
    expect(states.length).toBeGreaterThan(2);
    // a narrow screen: the panel covers the right half instead
    const narrow = fakeHost(1000, 1100);
    const rb2 = createRightBrowser(() => narrow.host);
    await rb2.open('https://x.example/');
    expect(narrow.calls.some(c => c.startsWith('width'))).toBe(false);
    expect(rb2.state().width).toBe(500);
    const empty = createRightBrowser(() => fakeHost().host);
    await empty.showLast();
    expect(empty.state().open).toBe(false);
  });

  it('B-01 URL rules and geometry', () => {
    expect(isHttpsUrl('https://a')).toBe(true);
    expect(isHttpsUrl('file:///etc/passwd')).toBe(false);
    expect(isHttpsUrl('nope')).toBe(false);
    expect(pageUrlAllowed('http://127.0.0.1:5/x')).toBe(false);
    expect(pageUrlAllowed('http://127.0.0.1:5/x', true)).toBe(true);
    expect(pageUrlAllowed('http://evil.example/', true)).toBe(false);
    expect(pageUrlAllowed('bad', true)).toBe(false);
    expect(widenBy(1000, 1300)).toBe(0);
    expect(panelBounds({ width: 1480, height: 680 }, true)).toEqual({ x: 1000, y: 53, width: 480, height: 627 });
  });
});

describe('ipc', () => {
  it('H-02 a failing handler answers one plain sentence; the raw error only goes to the log, secrets masked', async () => {
    const logged: string[] = [];
    registerIpc({ 'protect:get': () => { throw Object.assign(new Error('EACCES: password: hunter2'), { code: 'EACCES' }); } } as never, undefined, l => logged.push(l));
    const r = await handlers.get('buddy:protect:get')!({}, undefined) as { reason: string };
    expect(r.reason).toContain('杀毒软件');
    expect(logged[0]).not.toContain('hunter2');
    expect(await handlers.get('buddy:fix:run')!({}, undefined)).toEqual({ ok: false, reason: '没做成，再试一次。' });
    registerIpc({ 'fix:run': async () => ({ ok: true }) } as never, async c => (c === 'fix:run' ? 'version-required' : false));
    expect(await handlers.get('buddy:fix:run')!({}, undefined)).toMatchObject({ kind: 'version-required' });
    expect(await handlers.get('buddy:shop:open')!({}, undefined)).toMatchObject({ kind: 'network' });
    registerIpc({ 'fix:run': async () => ({ ok: true }) } as never, async () => true, () => { throw new Error('log down'); });
    expect(await handlers.get('buddy:fix:run')!({}, undefined)).toEqual({ ok: true });
    expect(fallbackReason(Object.assign(new Error('x'), { code: 'ENOSPC' }))).toContain('磁盘满了');
    expect(fallbackReason(new Error('fetch failed'))).toContain('网络');
    expect(fallbackReason('weird')).toBe('没做成，再试一次。');
    const send = vi.fn();
    sendEvent({ isDestroyed: () => false, webContents: { send } } as never, 'network', 'online');
    sendEvent(null, 'network', 'online');
    expect(send).toHaveBeenCalledWith('event:network', 'online');
    expect(sent).toEqual([]);
  });

  it('Z-02 release builds refuse debugging switches; only a repo run or a drive build may be debugged', () => {
    expect(debuggable(true, {})).toBe(false);
    expect(debuggable(false, {})).toBe(true);
    expect(debuggable(true, { claudebuddyDebuggable: true })).toBe(true);
    expect(debugSwitchesIn(s => s === 'remote-debugging-port')).toEqual(['remote-debugging-port']);
  });
});
