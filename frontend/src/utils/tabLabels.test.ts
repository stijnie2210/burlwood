import { describe, it, expect } from 'vitest';
import { pathHints, splitForMiddleEllipsis, shortenPath } from './tabLabels';

describe('pathHints', () => {
  it('leaves unique names alone', () => {
    expect(
      pathHints([
        { path: '/w/app', name: 'app' },
        { path: '/w/api', name: 'api' },
      ])
    ).toEqual(['', '']);
  });

  it('names the parent folder that tells same-named repos apart', () => {
    expect(
      pathHints([
        { path: '/Users/me/work/app', name: 'app' },
        { path: '/Users/me/hobby/app', name: 'app' },
        { path: '/Users/me/work/api', name: 'api' },
      ])
    ).toEqual(['work', 'hobby', '']);
  });

  it('goes up as far as it must', () => {
    expect(
      pathHints([
        { path: '/a/x/app', name: 'app' },
        { path: '/b/x/app', name: 'app' },
      ])
    ).toEqual(['a/x', 'b/x']);
  });

  it('treats names that differ only in case as the same', () => {
    expect(
      pathHints([
        { path: 'C:\\work\\App', name: 'App' },
        { path: 'C:\\hobby\\app', name: 'app' },
      ])
    ).toEqual(['work', 'hobby']);
  });
});

describe('splitForMiddleEllipsis', () => {
  it('keeps short names whole', () => {
    expect(splitForMiddleEllipsis('burlwood')).toEqual(['burlwood', '']);
  });

  it('keeps the last word as the tail', () => {
    expect(splitForMiddleEllipsis('fleetport-portal-infrastructure-terraform')).toEqual([
      'fleetport-portal-infrastructure',
      '-terraform',
    ]);
    expect(splitForMiddleEllipsis('verhees-textiles-app')).toEqual(['verhees-textiles', '-app']);
  });

  it('falls back to the last six characters', () => {
    expect(splitForMiddleEllipsis('averyveryverylongname')).toEqual(['averyveryverylo', 'ngname']);
  });
});

describe('shortenPath', () => {
  it('replaces the home folder with ~', () => {
    expect(shortenPath('/Users/me/work/app')).toBe('~/work/app');
    expect(shortenPath('/home/me/app')).toBe('~/app');
    expect(shortenPath('/opt/app')).toBe('/opt/app');
  });
});
