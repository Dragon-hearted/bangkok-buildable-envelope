import { describe, expect, it, vi } from 'vitest';
import type { SiteInput, SiteResult } from '../core/types';
import type { SiteData } from './siteData';
import { createSiteStore, summarize } from './store';
import { BLOCK_PLOT, realRoads, realStations, realZone, SUKHUMVIT_PLOT, sukhumvitEdgeMovedBack } from './testkit';

const DATA: SiteData = {
  buildings: { type: 'FeatureCollection', features: [] },
  roads: realRoads,
  stations: realStations,
  zone: realZone,
};

function envelope(kind: 'ordinary' | 'highRise', maxHeightM: number) {
  return { kind, bands: [], maxHeightM, reason: null, capped: false, geometryCheckFailed: false };
}

function setup() {
  const frames: (() => void)[] = [];
  const inputs: SiteInput[] = [];
  const compute = vi.fn((input: SiteInput) => {
    inputs.push(input);
    return {
      plotAreaM2: 1800,
      rules: [],
      warnings: [],
      envelope: { ordinary: envelope('ordinary', 23), highRise: envelope('highRise', 50) },
      maxGfaM2: 14400,
    } as unknown as SiteResult;
  });
  const store = createSiteStore({ compute, schedule: (cb) => frames.push(cb) });
  const nextFrame = () => frames.splice(0).forEach((cb) => cb());
  return { store, compute, inputs, frames, nextFrame };
}

describe('site store', () => {
  it('coalesces many edits into one compute per frame', () => {
    const { store, compute, frames, nextFrame } = setup();
    store.setData(DATA);
    store.setPlot(SUKHUMVIT_PLOT);
    store.setType('hotel');
    store.setType('office');
    store.setDisabledRules(['reg33-setback']);
    expect(frames).toHaveLength(1);
    expect(compute).not.toHaveBeenCalled();
    nextFrame();
    expect(compute).toHaveBeenCalledTimes(1);
    expect(store.getState().computeCount).toBe(1);
    expect(compute.mock.calls[0][0]).toMatchObject({ type: 'office', disabledRules: ['reg33-setback'] });
  });

  it('notifies each input change at once, and the result once per frame', () => {
    const { store, nextFrame } = setup();
    const seen: (string | null)[] = [];
    store.subscribe(() => seen.push(store.getState().result ? `result ${store.getState().type}` : store.getState().type));
    store.setPlot(SUKHUMVIT_PLOT);
    store.setType('hotel');
    expect(seen).toEqual(['condo', 'hotel']);
    nextFrame();
    expect(seen).toEqual(['condo', 'hotel', 'result hotel']);
  });

  it('a refused plot only sets the message: no compute starts (S8 C1)', () => {
    const { store, compute, frames, nextFrame } = setup();
    store.setPlotError('A plot can have at most 40 corners; this plot has 200. Draw a simpler plot.');
    expect(store.getState().plotError).toContain('at most 40 corners');
    expect(frames).toHaveLength(0);
    store.setPlot(SUKHUMVIT_PLOT);
    nextFrame();
    store.setPlotError('The plot crosses itself. Edges must not cross or touch.');
    expect(frames).toHaveLength(0);
    store.flush();
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it('on a slow plot a drag frame keeps the last designs, marked stale, and the drag end computes them (S8 C1)', () => {
    const frames: (() => void)[] = [];
    let t = 0;
    let made = 0;
    const compute = vi.fn((_input: SiteInput, opts: { designs?: SiteResult['designs'] } = {}) => {
      t += opts.designs ? 6 : 90; // designs are most of a slow compute
      return {
        plotAreaM2: 1800,
        rules: [],
        warnings: [],
        envelope: { ordinary: envelope('ordinary', 23), highRise: envelope('highRise', 50) },
        maxGfaM2: 14400,
        designs: opts.designs ?? (['A', 'B'] as const).map((id) => ({ id, made: ++made, floors: [], checklist: [] })),
      } as unknown as SiteResult;
    });
    const store = createSiteStore({ compute, schedule: (cb) => frames.push(cb), now: () => t });
    const nextFrame = () => frames.splice(0).forEach((cb) => cb());
    const moved = (dx: number) => SUKHUMVIT_PLOT.map(([lon, lat]): [number, number] => [lon + dx, lat]);

    store.setPlot(SUKHUMVIT_PLOT);
    nextFrame();
    const before = store.getState().result!.designs;
    expect(store.getState()).toMatchObject({ computeMs: 90, designsStale: false });

    store.setDragging(true);
    expect(frames).toHaveLength(0); // the drag start alone computes nothing
    for (const dx of [1e-6, 2e-6, 3e-6]) {
      store.setPlot(moved(dx));
      nextFrame();
      expect(compute.mock.calls.at(-1)![1]).toEqual({ designs: before });
      expect(store.getState().result!.designs).toBe(before);
      expect(store.getState()).toMatchObject({ computeMs: 6, designsStale: true });
    }
    expect(summarize(store.getState()).designsStale).toBe(true);

    store.setDragging(false);
    nextFrame();
    expect(compute.mock.calls.at(-1)![1]).toEqual({});
    expect(store.getState().designsStale).toBe(false);
    expect(store.getState().result!.designs).not.toBe(before);
    expect(compute).toHaveBeenCalledTimes(5);
  });

  it('on a fast plot a drag frame computes the designs, and the drag end adds no compute', () => {
    const { store, compute, frames, nextFrame } = setup();
    store.setPlot(SUKHUMVIT_PLOT);
    nextFrame();
    store.setDragging(true);
    store.setPlot(SUKHUMVIT_PLOT.map(([lon, lat]): [number, number] => [lon + 1e-6, lat]));
    nextFrame();
    expect((compute.mock.calls.at(-1) as unknown[])[1]).toEqual({});
    expect(store.getState().designsStale).toBe(false);
    store.setDragging(false);
    expect(frames).toHaveLength(0);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('flush runs a pending compute now', () => {
    const { store, compute } = setup();
    store.setPlot(SUKHUMVIT_PLOT);
    store.flush();
    expect(compute).toHaveBeenCalledTimes(1);
    store.flush();
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it('feeds the zone status and the station distance into compute', () => {
    const { store, inputs } = setup();
    store.setData(DATA);
    store.setPlot(SUKHUMVIT_PLOT);
    store.flush();
    expect(inputs[0].insideZone).toBe('inside');
    expect(inputs[0].stationDistanceM).toBeGreaterThan(0);
    expect(store.getState().station?.source).toBe('platform');
  });

  it('pre-fills a road edge from the data and turns an edited width into a user width', () => {
    const { store, inputs } = setup();
    store.setData(DATA);
    store.setPlot(SUKHUMVIT_PLOT);
    store.toggleRoadEdge(0);
    store.flush();
    expect(inputs.at(-1)!.roadEdges).toEqual([
      { edgeIndex: 0, roadName: 'Sukhumvit Road', widthM: 21, widthSource: 'measured' },
    ]);

    store.setRoadEdge(0, { widthM: 12 });
    store.flush();
    expect(inputs.at(-1)!.roadEdges[0]).toMatchObject({ widthM: 12, widthSource: 'user', roadName: 'Sukhumvit Road' });
    expect(store.getState().roadEdges[0].estimate?.widthM).toBe(21);

    store.toggleRoadEdge(0);
    store.flush();
    expect(inputs.at(-1)!.roadEdges).toEqual([]);
  });

  it('re-estimates an estimated road edge when the plot moves away from the road and back', () => {
    const { store, inputs, nextFrame } = setup();
    store.setData(DATA);
    store.setPlot(SUKHUMVIT_PLOT);
    store.toggleRoadEdge(0);
    nextFrame();
    expect(inputs.at(-1)!.roadEdges[0]).toMatchObject({ roadName: 'Sukhumvit Road', widthM: 21, widthSource: 'measured' });

    // Edge 0 moved 40 m back: Sukhumvit is beyond 30 m, Soi Sukhumvit 20 is the nearest road now.
    store.setPlot(sukhumvitEdgeMovedBack(40));
    expect(store.getState().roadEdges[0].estimate?.name).toBe('Sukhumvit Road'); // until the frame runs
    nextFrame();
    expect(inputs.at(-1)!.roadEdges[0]).toEqual({
      edgeIndex: 0,
      roadName: 'Soi Sukhumvit 20',
      widthM: 6,
      widthSource: 'class',
    });
    expect(store.getState().roadEdges[0].estimate!.distanceM).toBeGreaterThan(7);

    store.setPlot([...SUKHUMVIT_PLOT]);
    nextFrame();
    expect(inputs.at(-1)!.roadEdges[0]).toMatchObject({ roadName: 'Sukhumvit Road', widthM: 21, widthSource: 'measured' });
    expect(store.getState().roadEdges[0].estimate!.distanceM).toBeLessThan(8);
  });

  it('an estimated road edge goes missing when no road is within 30 m, and is filled again on the way back', () => {
    const { store, inputs, nextFrame } = setup();
    store.setData(DATA);
    store.setPlot(SUKHUMVIT_PLOT);
    store.toggleRoadEdge(0);
    nextFrame();
    // Same corner count, so the store treats it as an edit of the same plot.
    store.setPlot(BLOCK_PLOT);
    nextFrame();
    expect(store.getState().roadEdges[0]).toMatchObject({ edgeIndex: 0, roadName: '', widthM: null, estimate: null });
    expect(inputs.at(-1)!.roadEdges).toEqual([]);
    store.setPlot([...SUKHUMVIT_PLOT]);
    nextFrame();
    expect(inputs.at(-1)!.roadEdges[0]).toMatchObject({ roadName: 'Sukhumvit Road', widthM: 21 });
  });

  it('a width the user entered stays when the plot moves; the name and the map data beside it follow the edge', () => {
    const { store, inputs, nextFrame } = setup();
    store.setData(DATA);
    store.setPlot(SUKHUMVIT_PLOT);
    store.setRoadEdge(0, { widthM: 12 });
    nextFrame();
    store.setPlot(sukhumvitEdgeMovedBack(40));
    nextFrame();
    const edge = store.getState().roadEdges[0];
    // S5 W7: the name is not typed, so it is the road the edge faces now, and compute (the access reason) gets it.
    expect(edge).toMatchObject({ widthM: 12, widthSource: 'user', userWidth: true, roadName: 'Soi Sukhumvit 20' });
    expect(edge.estimate).toMatchObject({ name: 'Soi Sukhumvit 20', widthM: 6 });
    expect(inputs.at(-1)!.roadEdges[0]).toMatchObject({ widthM: 12, widthSource: 'user', roadName: 'Soi Sukhumvit 20' });

    // A typed name stays too.
    store.setRoadEdge(0, { roadName: 'Private lane' });
    store.setPlot([...SUKHUMVIT_PLOT]);
    nextFrame();
    expect(store.getState().roadEdges[0]).toMatchObject({ roadName: 'Private lane', widthM: 12, estimate: { widthM: 21 } });
  });

  it('a width that is not a number, not above 0 or over 100 m is stored as missing and left out of compute', () => {
    const { store, inputs, nextFrame } = setup();
    store.setData(DATA);
    store.setPlot(SUKHUMVIT_PLOT);
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, 100.5, 1e9]) {
      store.setRoadEdge(0, { widthM: bad });
      nextFrame();
      expect(store.getState().roadEdges[0], String(bad)).toMatchObject({ widthM: null, userWidth: true });
      expect(inputs.at(-1)!.roadEdges, String(bad)).toEqual([]);
    }
    store.setRoadEdge(0, { widthM: 100 });
    nextFrame();
    expect(inputs.at(-1)!.roadEdges[0]).toMatchObject({ widthM: 100, widthSource: 'user' });
  });

  it('a road edge marked before the site data loaded is filled when the data arrives', () => {
    const { store, inputs, nextFrame } = setup();
    store.setPlot(SUKHUMVIT_PLOT);
    store.toggleRoadEdge(0);
    nextFrame();
    expect(store.getState().roadEdges[0].widthM).toBeNull();
    store.setData(DATA);
    nextFrame();
    expect(inputs.at(-1)!.roadEdges[0]).toMatchObject({ roadName: 'Sukhumvit Road', widthM: 21 });
  });

  it('road mode needs a plot, and a new plot turns it off', () => {
    const { store } = setup();
    store.setRoadMode(true);
    expect(store.getState().roadMode).toBe(false);
    store.setPlot(SUKHUMVIT_PLOT);
    store.setRoadMode(true);
    expect(store.getState().roadMode).toBe(true);
    store.setPlot(sukhumvitEdgeMovedBack(5));
    expect(store.getState().roadMode).toBe(true);
    store.setPlot(null);
    expect(store.getState().roadMode).toBe(false);
  });

  it('leaves out a road edge with a missing width', () => {
    const { store, inputs } = setup();
    store.setData(DATA);
    store.setPlot(SUKHUMVIT_PLOT);
    store.setRoadEdge(1, { widthM: Number.NaN });
    store.flush();
    expect(store.getState().roadEdges[0]).toMatchObject({ edgeIndex: 1, widthM: null });
    expect(inputs.at(-1)!.roadEdges).toEqual([]);
  });

  it('a new plot (after null) starts with no road edges', () => {
    const { store } = setup();
    store.setPlot(SUKHUMVIT_PLOT);
    store.setRoadEdge(0, { widthM: 10 });
    store.setPlot(null);
    store.setPlot(SUKHUMVIT_PLOT);
    expect(store.getState().roadEdges).toEqual([]);
  });

  it('reports a compute error instead of throwing', () => {
    const store = createSiteStore({
      compute: () => {
        throw new Error('boom');
      },
      schedule: () => {},
    });
    store.setPlot(SUKHUMVIT_PLOT);
    store.flush();
    expect(store.getState().computeError).toBe('boom');
    expect(summarize(store.getState()).computeError).toBe('boom');
  });

  it('summarize gives the envelope heights and counts', () => {
    const { store } = setup();
    store.setPlot(SUKHUMVIT_PLOT);
    store.flush();
    const s = summarize(store.getState());
    expect(s.ordinary).toMatchObject({ maxHeightM: 23, bandCount: 0 });
    expect(s.highRise).toMatchObject({ maxHeightM: 50 });
    expect(s.maxGfaM2).toBe(14400);
  });
});
