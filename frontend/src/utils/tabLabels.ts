export interface NamedPath {
  path: string;
  name: string;
}

function segments(path: string): string[] {
  return path.split(/[\\/]/).filter(Boolean);
}

// 'work' for ~/work/app next to ~/hobby/app; empty when the name is unique.
export function pathHints(tabs: NamedPath[]): string[] {
  const parents = tabs.map((t) => segments(t.path).slice(0, -1));
  const key = (i: number) => tabs[i].name.toLowerCase();
  return tabs.map((_, i) => {
    const same = tabs.map((_, j) => j).filter((j) => key(j) === key(i));
    if (same.length < 2) {
      return '';
    }
    const suffix = (j: number, depth: number) => parents[j].slice(-depth).join('/');
    for (let depth = 1; depth <= parents[i].length; depth++) {
      const mine = suffix(i, depth);
      if (same.every((j) => j === i || suffix(j, depth) !== mine)) {
        return mine;
      }
    }
    return parents[i].join('/');
  });
}

// Repo names often share a prefix and differ at the end, so the middle goes.
export function splitForMiddleEllipsis(name: string): [string, string] {
  if (name.length <= 14) {
    return [name, ''];
  }
  const zone = name.slice(-10);
  const sep = Math.max(zone.lastIndexOf('-'), zone.lastIndexOf('_'), zone.lastIndexOf('.'));
  const cut = sep >= 0 ? name.length - 10 + sep : name.length - 6;
  return [name.slice(0, cut), name.slice(cut)];
}

export function shortenPath(path: string): string {
  return path.replace(/^\/Users\/[^/]+/, '~').replace(/^\/home\/[^/]+/, '~');
}
