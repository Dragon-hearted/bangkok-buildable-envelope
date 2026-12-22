import { describe, expect, it } from 'vitest';
import { attributionLine, failureNotice, layersToHide, TIMED_OUT } from './photoreal';
import { usableTileset } from './photorealTileset';

describe('attributionLine (Google: split on ";", count, most frequent first, joined with "; ")', () => {
  it('counts each source across tiles and sorts by frequency', () => {
    expect(attributionLine(['Google; Airbus', 'Maxar Technologies; Google', 'Airbus;Google'])).toBe(
      'Google; Airbus; Maxar Technologies',
    );
  });

  it('sorts equal counts alphabetically, trims, and skips empty parts and tiles without a copyright', () => {
    expect(attributionLine([' Data B ;; Data A', undefined, '', 'Data A; Data B'])).toBe('Data A; Data B');
    expect(attributionLine(['Fixture B; Google', 'Google; Fixture A'])).toBe('Google; Fixture A; Fixture B');
    expect(attributionLine([])).toBe('');
  });
});

describe('layersToHide', () => {
  it('hides the base map and the Overture buildings, keeps our layers and terra-draw', () => {
    const ids = [
      'background',
      'water',
      'road_major',
      'building-3d',
      'label_city',
      'td-polygon',
      'site-buildings-est',
      'site-buildings-real',
      'site-zone-line',
      'site-design',
      'site-envelope-ordinary',
      'td-point',
    ];
    expect(layersToHide(ids)).toEqual([
      'background',
      'water',
      'road_major',
      'building-3d',
      'label_city',
      'site-buildings-est',
      'site-buildings-real',
    ]);
  });
});

describe('usableTileset', () => {
  const box = { box: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1] };
  const leaf = { boundingVolume: box, geometricError: 0, content: { uri: 'a.glb' } };
  const root = (r: unknown) => ({ asset: { version: '1.0' }, geometricError: 1, root: r });

  it('takes a root with content, or with children that all have bounding volumes', () => {
    expect(usableTileset(root({ boundingVolume: box, content: { uri: 'a.json' } }), true)).toBe(true);
    expect(usableTileset(root({ boundingVolume: { sphere: [0, 0, 0, 5] }, children: [leaf, { ...leaf, children: [leaf] }] }), true)).toBe(true);
    expect(usableTileset(root({ boundingVolume: { region: [0, 0, 1, 1, 0, 10] }, children: [leaf] }), true)).toBe(true);
  });

  it('refuses what loaders.gl would throw on, or a root that leads nowhere', () => {
    expect(usableTileset(root({}), true)).toBe(false);
    expect(usableTileset(root({ boundingVolume: {}, children: [leaf] }), true)).toBe(false);
    expect(usableTileset(root({ boundingVolume: { box: [1, 2, 3] }, children: [leaf] }), true)).toBe(false);
    expect(usableTileset(root({ boundingVolume: box, children: [{ content: { uri: 'a.glb' } }] }), true)).toBe(false);
    expect(usableTileset(root({ boundingVolume: box, children: [null] }), true)).toBe(false);
    expect(usableTileset(root({ boundingVolume: box, children: 'a' }), true)).toBe(false);
    expect(usableTileset(root({ boundingVolume: box }), true)).toBe(false);
    expect(usableTileset({ asset: { version: '2.0' }, root: leaf }, true)).toBe(false);
    expect(usableTileset(null, true)).toBe(false);
  });

  it('takes a nested tileset with no tiles below its root, which only the top-level root may not', () => {
    expect(usableTileset({ root: { boundingVolume: box } }, false)).toBe(true);
    expect(usableTileset({ root: { boundingVolume: box, children: [{}] } }, false)).toBe(false);
  });
});

describe('failureNotice', () => {
  it('words a timeout on its own, and other failures with their reason', () => {
    expect(failureNotice(TIMED_OUT)).toBe('The photoreal view took too long to load. The standard map is back.');
    expect(failureNotice('Google returned 403')).toBe('The photoreal view could not load (Google returned 403). The standard map is back.');
  });
});
