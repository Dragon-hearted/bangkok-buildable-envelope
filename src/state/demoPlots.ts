// Three demo plots, each one click: the corners, the edges that face a road, and a building type. Road names and
// widths are not written here: they come from public/data/roads.geojson like any drawn plot's (src/state/demoPlots.test.ts
// checks which roads they get and that each plot is inside zone ย.10-7).
import type { LonLat } from '../core/geo/projection';
import type { BuildingType } from '../core/types';

export type DemoId = 'sukhumvit' | 'soi' | 'corner';

export interface DemoPlot {
  id: DemoId;
  /** Button text. */
  label: string;
  /** One line on what the demo shows. */
  about: string;
  /** Open ring, lon/lat. */
  plot: LonLat[];
  /** Edges (0-based, edge i runs from corner i to corner i + 1) that face a public road. */
  roadEdges: number[];
  type: BuildingType;
  /** Camera bearing for the demo, where the default view would look through a tall neighbour. */
  bearing?: number;
}

export const DEMO_PLOTS: readonly DemoPlot[] = [
  {
    id: 'sukhumvit',
    label: 'Sukhumvit Road',
    about: 'An irregular 8-corner office plot on Sukhumvit Road, east of Soi 22, 430 m from BTS Phrom Phong.',
    plot: [
      [100.5655363, 13.7332668],
      [100.5658818, 13.733025],
      [100.5658048, 13.7328749],
      [100.5656777, 13.732842],
      [100.5655941, 13.7326677],
      [100.5653342, 13.7327942],
      [100.5653564, 13.7329781],
      [100.5653959, 13.7331389],
    ],
    roadEdges: [0],
    type: 'office',
  },
  {
    id: 'soi',
    label: 'Narrow soi',
    about: 'A condo plot on Soi Sukhumvit 20, a 6 m soi: too narrow for a high-rise (Reg 33 ข้อ 2).',
    plot: [
      [100.5639581, 13.7320685],
      [100.5639522, 13.7317988],
      [100.5643072, 13.7317734],
      [100.5643289, 13.7319169],
      [100.5642952, 13.7320705],
    ],
    roadEdges: [0],
    type: 'condo',
    // A 78 m tower stands 55 m south-south-east of the plot, in front of the default camera: look from the east.
    bearing: -70,
  },
  {
    id: 'corner',
    label: 'Corner plot',
    about: 'A hotel plot on the corner of Sukhumvit Road and Soi Sukhumvit 22: the 2x plane is measured to the wider road (Reg 55 ข้อ 46).',
    plot: [
      [100.5648609, 13.7337394],
      [100.5651163, 13.7335607],
      [100.565112, 13.733183],
      [100.5647603, 13.7331867],
    ],
    roadEdges: [0, 1],
    type: 'hotel',
  },
];

export const demoPlot = (id: DemoId): DemoPlot | undefined => DEMO_PLOTS.find((d) => d.id === id);
