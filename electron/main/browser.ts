// The right-side browser (B-01): only a panel on the window's right edge, only https pages, its own session partition
// (never the user's browser). The page draws the bar above it (back, reload, address, ✕); this file places the view.
// The window widens ~480px for it when the screen has room, otherwise the panel covers the right half.
import { BrowserWindow, WebContentsView, screen } from 'electron';

export const BROWSER_PARTITION = 'persist:claudebuddy-browser';
export const PANEL_WIDTH = 480;
export const MIN_WIDEN = 400;
/** Height of the bar the page draws above the view */
export const BAR_HEIGHT = 53;
/** WebRTC only through the proxy, i.e. never straight out (no local IPs either) */
export const WEBRTC_POLICY = 'disable_non_proxied_udp';

/** B-01: only https: URLs may be loaded, navigated to or opened as a popup */
export const isHttpsUrl = (url: string): boolean => { try { return new URL(url).protocol === 'https:'; } catch { return false; } };
/** Test runs only (sandbox + fake servers on http://127.0.0.1): those pages may load too. Release builds never pass it */
export const pageUrlAllowed = (url: string, loopbackHttp = false): boolean => {
  if (isHttpsUrl(url)) return true;
  if (!loopbackHttp) return false;
  try { const u = new URL(url); return u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost'); } catch { return false; }
};

export interface Bounds { x: number; y: number; width: number; height: number }
export interface BrowserState { open: boolean; url: string; canGoBack: boolean; width: number }

/** How much the window grows: up to 480px, nothing when less than 400px of screen is left */
export function widenBy(contentWidth: number, screenWidth: number): number {
  const room = Math.min(PANEL_WIDTH, screenWidth - contentWidth);
  return room >= MIN_WIDEN ? room : 0;
}

/** Where the view sits inside the content area */
export function panelBounds(content: { width: number; height: number }, widened: boolean): Bounds {
  const width = widened ? PANEL_WIDTH : content.width - Math.floor(content.width / 2);
  return { x: content.width - width, y: BAR_HEIGHT, width, height: content.height - BAR_HEIGHT };
}

export interface ViewHost {
  load(url: string): Promise<void>;
  currentUrl(): string;
  canGoBack(): boolean;
  goBack(): void;
  reload(): void;
  setBounds(b: Bounds): void;
  contentSize(): { width: number; height: number };
  setContentWidth(width: number): void;
  screenWidth(): number;
  onNavigate(cb: () => void): void;
  onResize(cb: () => void): void;
  destroy(): void;
}

export interface RightBrowser { open(url: string): Promise<void>; close(): void; back(): void; reload(): void; state(): BrowserState; showLast(): Promise<void> }

export function createRightBrowser(makeHost: () => ViewHost, onState: (s: BrowserState) => void = () => undefined, allowed: (url: string) => boolean = isHttpsUrl): RightBrowser {
  let host: ViewHost | null = null;
  let widened = 0;
  let last = '';
  const state = (): BrowserState => ({
    open: !!host, url: host ? host.currentUrl() || last : '', canGoBack: host?.canGoBack() ?? false,
    width: host ? panelBounds(host.contentSize(), widened > 0).width : 0,
  });
  const emit = () => onState(state());
  const place = () => { if (host) host.setBounds(panelBounds(host.contentSize(), widened > 0)); };
  const ensure = () => {
    if (host) return host;
    const h = makeHost();
    host = h;
    const { width } = h.contentSize();
    widened = widenBy(width, h.screenWidth());
    if (widened) h.setContentWidth(width + widened);
    h.onNavigate(emit);
    h.onResize(() => { place(); emit(); });
    place();
    return h;
  };
  return {
    async open(url) {
      if (!allowed(url)) return;
      last = url;
      const h = ensure();
      // The panel shows at once; the page fills in when it has loaded
      emit();
      await h.load(url).catch(() => undefined);
      emit();
    },
    async showLast() { if (last) await this.open(last); },
    close() {
      if (!host) return;
      const h = host;
      host = null;
      if (widened) h.setContentWidth(h.contentSize().width - widened);
      widened = 0;
      h.destroy();
      emit();
    },
    back() { if (host?.canGoBack()) host.goBack(); },
    reload() { host?.reload(); },
    state,
  };
}

/** The real view: a WebContentsView on its own partition */
/** fixedScreenWidth: test runs only. Their window sits off every screen, so the real screen says nothing; a fixed width
 *  keeps the widen-or-cover choice (and the screenshots) the same on every computer */
export function electronViewHost(win: BrowserWindow, opts: { loopbackHttp?: boolean; fixedScreenWidth?: number } = {}): ViewHost {
  const view = new WebContentsView({ webPreferences: { partition: BROWSER_PARTITION, contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.contentView.addChildView(view);
  const wc = view.webContents;
  wc.setWebRTCIPHandlingPolicy(WEBRTC_POLICY);
  wc.setWindowOpenHandler(({ url }) => { if (pageUrlAllowed(url, opts.loopbackHttp)) void wc.loadURL(url).catch(() => undefined); return { action: 'deny' }; });
  wc.on('will-navigate', (event, url) => { if (!pageUrlAllowed(url, opts.loopbackHttp)) event.preventDefault(); });
  wc.on('will-redirect', (event, url) => { if (!pageUrlAllowed(url, opts.loopbackHttp)) event.preventDefault(); });
  const navs: (() => void)[] = [];
  const resizes: (() => void)[] = [];
  wc.on('did-navigate', () => navs.forEach(cb => cb()));
  wc.on('did-navigate-in-page', () => navs.forEach(cb => cb()));
  const onResize = () => resizes.forEach(cb => cb());
  win.on('resize', onResize);
  return {
    load: url => wc.loadURL(url),
    currentUrl: () => wc.getURL(),
    canGoBack: () => wc.navigationHistory.canGoBack(),
    goBack: () => wc.navigationHistory.goBack(),
    reload: () => wc.reload(),
    setBounds: b => view.setBounds(b),
    contentSize: () => { const [width, height] = win.getContentSize(); return { width, height }; },
    setContentWidth: width => { const [, height] = win.getContentSize(); win.setContentSize(width, height); },
    screenWidth: () => opts.fixedScreenWidth ?? screen.getDisplayMatching(win.getBounds()).workArea.width,
    onNavigate: cb => { navs.push(cb); },
    onResize: cb => { resizes.push(cb); },
    destroy: () => { win.off('resize', onResize); if (!win.isDestroyed()) win.contentView.removeChildView(view); wc.close(); },
  };
}
