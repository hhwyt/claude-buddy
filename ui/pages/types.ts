import type { BuddyApi } from '../api.js';

export type Route = 'protect' | 'tools' | 'learn' | 'shop' | 'community' | 'settings';
export interface GoOptions { copied?: boolean; highlight?: 'ip' }
export interface PageContext { api: BuddyApi; root: HTMLElement; go(route: Route, opts?: GoOptions): void; copied?: boolean; highlight?: 'ip'; os: 'mac' | 'win' }
export type Page = (ctx: PageContext) => void | (() => void) | Promise<void | (() => void)>;
