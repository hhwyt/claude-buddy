// V-03 界面不解释自己: explanations live in an ⓘ that shows on hover or focus, never as text on the page.
import { h } from '../dom.js';

export const tip = (text: string | undefined): HTMLElement | null =>
  text ? h('span', { class: 'tip-i', tabindex: '0', 'data-tip': text, 'aria-label': text }, 'i') : null;
