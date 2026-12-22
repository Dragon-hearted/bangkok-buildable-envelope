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
  buildingCentroids: [],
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

  it('a width the user entered stays when the plot moves; the map data beside it is refreshed', () => {
    const { store, inputs, nextFrame } = setup();
    store.setData(DATA);
    store.setPlot(SUKHUMVIT_PLOT);
    store.setRoadEdge(0, { widthM: 12 });
    nextFrame();
    store.setPlot(sukhumvitEdgeMovedBack(40));
    nextFrame();
    const edge = store.getState().roadEdges[0];
    expect(edge).toMatchObject({ widthM: 12, widthSource: 'user', userWidth: true, roadName: 'Sukhumvit Road' });
    expect(edge.estimate).toMatchObject({ name: 'Soi Sukhumvit 20', widthM: 6 });
    expect(inputs.at(-1)!.roadEdges[0]).toMatchObject({ widthM: 12, widthSource: 'user' });

    // A typed name stays too.
    store.setRoadEdge(0, { roadName: 'Private lane' });
    store.setPlot([...SUKHUMVIT_PLOT]);
    nextFrame();
    expect(store.getState().roadEdges[0]).toMatchObject({ roadName: 'Private lane', widthM: 12, estimate: { widthM: 21 } });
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
