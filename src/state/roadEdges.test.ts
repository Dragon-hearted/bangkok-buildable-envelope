import { describe, expect, it } from 'vitest';
import type { LonLat } from '../core/geo/projection';
import type { RoadEstimate } from './nearestRoad';
import {
  parseWidth,
  remapRoadEdges,
  roadEdgeFrom,
  toRoadEdgeInputs,
  usableWidth,
  withEstimate,
  type RoadEdgeState,
} from './roadEdges';

const P: LonLat[] = [
  [100.56, 13.73],
  [100.561, 13.73],
  [100.561, 13.731],
  [100.56, 13.731],
];
const edge = (edgeIndex: number, widthM: number | null = 10): RoadEdgeState => ({
  edgeIndex,
  roadName: `Road ${edgeIndex}`,
  widthM,
  widthSource: 'class',
  estimate: null,
  userWidth: false,
  userName: false,
});
const indices = (edges: RoadEdgeState[]) => edges.map((e) => e.edgeIndex);

describe('remapRoadEdges', () => {
  it('keeps indices when a corner is dragged', () => {
    const moved: LonLat[] = [P[0], P[1], [100.5615, 13.7312], P[3]];
    expect(indices(remapRoadEdges(P, moved, [edge(1), edge(3)]))).toEqual([1, 3]);
  });

  it('splits a road edge when a corner is added on it, and shifts the later ones', () => {
    const added: LonLat[] = [P[0], [100.5605, 13.7299], P[1], P[2], P[3]];
    const out = remapRoadEdges(P, added, [edge(0), edge(2)]);
    expect(indices(out)).toEqual([0, 1, 3]);
    expect(out[1].roadName).toBe('Road 0');
    expect(out[2].roadName).toBe('Road 2');
  });

  it('drops a road edge whose end corner was removed', () => {
    const removed: LonLat[] = [P[0], P[1], P[3]];
    expect(indices(remapRoadEdges(P, removed, [edge(0), edge(1), edge(3)]))).toEqual([0, 2]);
  });

  it('follows the closing edge when a corner is added after the last one', () => {
    const added: LonLat[] = [...P, [100.5595, 13.7305]];
    expect(indices(remapRoadEdges(P, added, [edge(3)]))).toEqual([3, 4]);
  });
});

const est = (name: string, widthM: number, source: RoadEstimate['source'] = 'class'): RoadEstimate => ({
  name,
  widthM,
  source,
  roadClass: 'unclassified',
  distanceM: 4,
  angleDeg: 1,
  parallel: true,
});

describe('road edge estimates', () => {
  it('pre-fills from the estimate, or leaves the width missing', () => {
    expect(roadEdgeFrom(2, est('Soi 22', 6))).toMatchObject({
      edgeIndex: 2,
      roadName: 'Soi 22',
      widthM: 6,
      widthSource: 'class',
      userWidth: false,
    });
    expect(roadEdgeFrom(2, null)).toMatchObject({ roadName: '', widthM: null, widthSource: 'user', userWidth: false });
  });

  it('an estimated edge follows a new estimate, and goes missing with none', () => {
    const marked = roadEdgeFrom(0, est('Sukhumvit Road', 21, 'measured'));
    const moved = withEstimate(marked, est('Soi 20', 6));
    expect(moved).toMatchObject({ roadName: 'Soi 20', widthM: 6, widthSource: 'class' });
    const away = withEstimate(moved, null);
    expect(away).toMatchObject({ roadName: '', widthM: null, estimate: null, userWidth: false });
    const back = withEstimate(away, est('Sukhumvit Road', 21, 'measured'));
    expect(back).toMatchObject({ roadName: 'Sukhumvit Road', widthM: 21, widthSource: 'measured' });
  });

  it('an edge with a typed name but an estimated width keeps the name and follows the width', () => {
    const named = { ...roadEdgeFrom(0, est('Sukhumvit Road', 21, 'measured')), roadName: 'Front road', userName: true };
    expect(withEstimate(named, est('Soi 20', 6))).toMatchObject({ roadName: 'Front road', widthM: 6 });
  });

  it('a width or name the user typed stays; only the estimate beside it changes', () => {
    const typed: RoadEdgeState = {
      ...roadEdgeFrom(0, est('Sukhumvit Road', 21, 'measured')),
      widthM: 12,
      widthSource: 'user',
      userWidth: true,
      roadName: 'My road',
      userName: true,
    };
    const moved = withEstimate(typed, est('Soi 20', 6));
    expect(moved).toMatchObject({ roadName: 'My road', widthM: 12, widthSource: 'user', estimate: { name: 'Soi 20', widthM: 6 } });
    expect(withEstimate(typed, null)).toMatchObject({ widthM: 12, estimate: null });
  });

  it('a typed width with an estimated name: the name follows the road the edge faces now (S5 W7)', () => {
    const typedWidth: RoadEdgeState = {
      ...roadEdgeFrom(0, est('Sukhumvit Road', 21, 'measured')),
      widthM: 12,
      widthSource: 'user',
      userWidth: true,
    };
    expect(withEstimate(typedWidth, est('Soi 20', 6))).toMatchObject({ roadName: 'Soi 20', widthM: 12, widthSource: 'user' });
    expect(withEstimate(typedWidth, null)).toMatchObject({ roadName: '', widthM: 12, widthSource: 'user' });
  });
});

describe('road edge inputs', () => {
  it('passes only usable widths to compute, sorted', () => {
    const out = toRoadEdgeInputs([edge(3), edge(1, null), edge(0, 0), edge(2, Number.NaN), edge(4, -1), edge(0), edge(5, 101)]);
    expect(out.map((e) => e.edgeIndex)).toEqual([0, 3]);
  });
});

describe('parseWidth (S8 W5)', () => {
  it('reads a comma as a decimal point', () => {
    expect(parseWidth('1,5')).toBe(1.5);
    expect(parseWidth('12,5')).toBe(12.5);
    expect(parseWidth(' 12 ')).toBe(12);
    expect(parseWidth('12.5')).toBe(12.5);
    expect(parseWidth('12.')).toBe(12);
    expect(parseWidth(',5')).toBe(0.5);
    expect(parseWidth('100')).toBe(100);
  });

  it('gives null for an empty field and NaN for anything that is not a plain number', () => {
    expect(parseWidth('')).toBeNull();
    expect(parseWidth('   ')).toBeNull();
    for (const bad of ['-5', '+5', '1e9', '1,5,0', '1.5.0', '1,5.0', '12 m', 'abc', '--', '1 2', 'Infinity', '0x10', ',']) {
      expect(parseWidth(bad), bad).toBeNaN();
    }
  });

  it('feeds usableWidth: zero and over 100 m stay unusable', () => {
    expect(usableWidth(parseWidth('0'))).toBe(false);
    expect(usableWidth(parseWidth('100,5'))).toBe(false);
    expect(usableWidth(parseWidth('100,0'))).toBe(true);
  });
});
