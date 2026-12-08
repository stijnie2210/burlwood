export type Platform = 'mac' | 'windows' | 'linux';

export const platform: Platform = /Windows/.test(navigator.userAgent)
  ? 'windows'
  : /Macintosh/.test(navigator.userAgent)
    ? 'mac'
    : 'linux';

export function shortcut(key: string, shift = false): string {
  if (platform === 'mac') {
    return `${shift ? '⇧' : ''}⌘${key}`;
  }
  return `Ctrl+${shift ? 'Shift+' : ''}${key}`;
}

// ⌘1–9 pick a tab, so the two views sit on ⌥⌘1/2. Elsewhere Ctrl+Alt is AltGr, which types ² and ³.
export function viewShortcut(n: 1 | 2): string {
  return platform === 'mac' ? `⌥⌘${n}` : `Ctrl+Shift+${n}`;
}
