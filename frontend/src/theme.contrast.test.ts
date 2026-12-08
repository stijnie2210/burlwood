/// <reference types="node" />
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Reads the token blocks straight from style.css, so a colour edit that drops below WCAG AA fails here. The
// macOS accent mixes (@supports block) can't be resolved outside WebKit; the fixed fallbacks are checked instead.
// Read from disk: Vitest hands CSS imports (?raw too) over empty.
const css = readFileSync(join(import.meta.dirname, 'style.css'), 'utf8');

type Tokens = Record<string, string>;
type RGBA = [number, number, number, number];

function tokenBlock(selector: string): Tokens {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) {
    throw new Error(`no ${selector} block in style.css`);
  }
  const body = css.slice(start, css.indexOf('\n}', start));
  return Object.fromEntries(
    [...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()])
  );
}

const dark = tokenBlock(':root');
const themes: Record<string, Tokens> = {
  dark,
  light: { ...dark, ...tokenBlock(":root[data-theme='light']") },
};

function parse(value: string, tokens: Tokens): RGBA {
  const ref = value.match(/^var\((--[\w-]+)\)$/);
  if (ref) {
    return parse(tokens[ref[1]], tokens);
  }
  if (value.startsWith('#')) {
    const hex =
      value.length === 4 ? [...value.slice(1)].map((c) => c + c).join('') : value.slice(1);
    return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).concat(1) as RGBA;
  }
  const rgba = value.match(/^rgba?\(([^)]*)\)$/);
  if (rgba) {
    const [r, g, b, a = 1] = rgba[1].split(',').map(Number);
    return [r, g, b, a];
  }
  throw new Error(`can't read colour ${value}`);
}

function over(top: RGBA, bottom: RGBA): RGBA {
  const a = top[3];
  return [0, 1, 2].map((i) => top[i] * a + bottom[i] * (1 - a)).concat(1) as RGBA;
}

function luminance([r, g, b]: RGBA): number {
  const [lr, lg, lb] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

function contrast(a: RGBA, b: RGBA): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const SURFACES = [
  '--surface-sunken',
  '--surface-base',
  '--surface-raised',
  '--surface-chrome',
  '--surface-tabbar',
  '--surface-overlay',
  '--surface-field',
  '--surface-control',
  '--surface-selected',
];

const TEXT = [
  '--text-primary',
  '--text-secondary',
  '--text-tertiary',
  '--accent-text',
  '--danger',
  '--warning',
  '--add',
  '--del',
  '--modified',
  '--untracked',
  '--tag',
  '--stash',
  '--add-fg',
  '--del-fg',
  '--theirs-fg',
  '--brand-sapwood',
];

describe.each(Object.entries(themes))('%s theme', (_, t) => {
  const color = (name: string) => parse(t[name], t);

  it.each(TEXT)('%s reads at 4.5:1 on every surface', (fg) => {
    for (const surface of SURFACES) {
      expect(contrast(color(fg), color(surface)), `${fg} on ${surface}`).toBeGreaterThanOrEqual(
        4.5
      );
    }
  });

  it('puts text at 4.5:1 on accent and danger fills', () => {
    expect(contrast(color('--text-on-accent'), color('--accent-fill'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(color('--text-on-accent'), color('--danger-fill'))).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps every syntax colour at 4.5:1 in a diff', () => {
    const syntax = Object.keys(t).filter((k) => k.startsWith('--syntax-'));
    expect(syntax.length).toBeGreaterThan(0);
    for (const name of syntax) {
      expect(contrast(color(name), color('--surface-sunken')), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  // Inside the changed-word wash code takes --add-fg / --del-fg (DiffLines.vue), checked below.
  it('keeps every syntax colour at 4.5:1 on added and removed lines', () => {
    const sunken = color('--surface-sunken');
    const syntax = Object.keys(t).filter((k) => k.startsWith('--syntax-'));
    for (const side of ['add', 'del']) {
      const line = over(color(`--${side}-line-bg`), sunken);
      for (const name of syntax) {
        expect(contrast(color(name), line), `${name} on ${side} line`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('keeps added and removed lines readable on their tints', () => {
    const sunken = color('--surface-sunken');
    const addLine = over(color('--add-line-bg'), sunken);
    const delLine = over(color('--del-line-bg'), sunken);
    expect(contrast(color('--add-fg'), addLine)).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(color('--add-fg'), over(color('--add-change-bg'), addLine))
    ).toBeGreaterThanOrEqual(4.5);
    expect(contrast(color('--del-fg'), delLine)).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(color('--del-fg'), over(color('--del-change-bg'), delLine))
    ).toBeGreaterThanOrEqual(4.5);
  });

  // Lanes are graphics, not text: WCAG asks 3:1 for those.
  it('draws every lane at 3:1 on the graph, selected rows included', () => {
    for (let i = 0; i < 7; i++) {
      for (const surface of ['--surface-base', '--surface-selected']) {
        expect(
          contrast(color(`--lane-${i}`), color(surface)),
          `--lane-${i} on ${surface}`
        ).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
