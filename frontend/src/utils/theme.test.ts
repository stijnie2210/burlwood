// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { applyTheme, themeVersion } from './theme';

describe('applyTheme', () => {
  beforeEach(() => {
    delete document.documentElement.dataset.theme;
  });

  it('sets the theme and tells canvases to repaint', () => {
    const before = themeVersion.value;
    applyTheme('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(themeVersion.value).toBe(before + 1);
  });

  it('does not repaint when the theme stays the same', () => {
    applyTheme('dark');
    const before = themeVersion.value;
    applyTheme('dark');
    expect(themeVersion.value).toBe(before);
  });

  it('falls back to dark for anything it does not know', () => {
    applyTheme('sepia');
    expect(document.documentElement.dataset.theme).toBe('dark');
    applyTheme(undefined);
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
