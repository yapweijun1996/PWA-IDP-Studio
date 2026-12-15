import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const css = readFileSync(resolve(process.cwd(), 'src/ds/tokens.css'), 'utf8');
const luminance = (hex: string) => { const channels = hex.replace('#', '').match(/../g)!.map(value => parseInt(value, 16) / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4); return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722; };
const blocks = [...css.matchAll(/(?:^:root|:root\[data-theme="dark"\])\s*\{([^}]+)\}/gm)].map(match => Object.fromEntries([...match[1].matchAll(/--([\w-]+):\s*(#[\da-f]{6})\s*;/gi)].map(token => [token[1], token[2]])));
const themes: Record<string, Record<string,string>> = { light: blocks[0], dark: { ...blocks[0], ...blocks[1] } };
for (const match of css.matchAll(/^:root(\[data-theme="dark"\])?\[data-accent="(\w+)"\]\s*\{([^}]+)\}/gm)) {
  const mode = match[1] ? 'dark' : 'light';
  const accent = Object.fromEntries([...match[3].matchAll(/--([\w-]+):\s*(#[\da-f]{6})\s*;/gi)].map(token => [token[1], token[2]]));
  themes[mode + '-' + match[2]] = { ...themes[mode], ...accent };
}
it('checks all three accents in both modes', () => expect(Object.keys(themes)).toHaveLength(6));
describe('WCAG AA token text pairings', () => {
  for (const [theme, tokens] of Object.entries(themes)) {
    const pairs: [string, string][] = [];
    for (const foreground of ['text', 'muted', 'disabled']) for (const background of ['background', 'surface', 'surface-alt', 'selected', 'hover', 'sidebar', 'topbar']) pairs.push([foreground, background]);
    for (const foreground of ['info', 'success', 'warning', 'danger']) for (const background of ['background', 'surface']) pairs.push([foreground, background]);
    pairs.push(['primary-text', 'primary'], ['primary', 'background'], ['primary', 'surface']);
    pairs.push(['rail-muted', 'rail'], ['primary', 'studio-canvas'], ['text', 'viewer-canvas'], ['rail-text', 'rail'], ['rail-text', 'rail-hover'], ['paper-ink', 'paper'], ['paper-ink', 'evidence-fill']);
    for (const foreground of ['text', 'muted', 'warning']) pairs.push([foreground, 'review-surface']);
    for (const [foreground, background] of pairs) it(`${theme}: ${foreground} on ${background}`, () => { const values = [luminance(tokens[foreground]), luminance(tokens[background])].sort((a, b) => b - a); expect((values[0] + 0.05) / (values[1] + 0.05)).toBeGreaterThanOrEqual(4.5); });
  }
});
// WCAG 1.4.11: the boundary of an input, button or drop target and the focus ring need 3:1 against the surface behind them.
describe('WCAG non-text token pairings', () => {
  for (const [theme, tokens] of Object.entries(themes)) {
    const pairs: [string, string][] = [
      ['rail-focus', 'rail'], ['rail-focus', 'rail-hover'],
      ['review-edge', 'review-surface'], ['evidence-edge', 'evidence-fill'],
    ];
    for (const foreground of ['control-border', 'focus']) {
      for (const background of ['background', 'surface', 'surface-alt', 'review-surface']) pairs.push([foreground, background]);
    }
    for (const [foreground, background] of pairs) {
      it(`${theme}: ${foreground} on ${background}`, () => {
        const values = [luminance(tokens[foreground]), luminance(tokens[background])].sort((a, b) => b - a);
        expect((values[0] + 0.05) / (values[1] + 0.05)).toBeGreaterThanOrEqual(3);
      });
    }
  }
});
