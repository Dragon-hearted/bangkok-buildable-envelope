// Inputs on which clipper2-js 1.2.4 returned wrong setback shapes (S3 validation, cycle 2), kept as regression
// cases. Rings are in metres; d is the setback of each edge (edge i runs ring[i] to ring[i + 1]).
import type { SiteInput } from '../types';
import type { XY } from './projection';

export interface FailingRing {
  id: string;
  /** What the cycle-2 code returned. */
  note: string;
  ring: XY[];
  d: number[];
}

/** From the validator's setbackPolygon stress run, seed 99 (stepped and notched plots). */
export const FAILING_RINGS: FailingRing[] = [
  {
    id: '#1089',
    note: 'worst vertex 1.379 m inside a setback; runs 1455.049 | 1480.308 | 1480.306 m²',
    ring: [
      [-14.228511, 62.872872],
      [-6.120293, 83.546289],
      [-5.460979, 83.287703],
      [5.217541, 110.514587],
      [-5.916146, 114.881274],
      [-5.73832, 115.334675],
      [-25.635962, 123.13863],
      [-44.600526, 74.784928],
    ],
    d: [2, 0, 1.2, 3, 1.2, 2, 1.2, 1.2],
  },
  {
    id: '#1797',
    note: 'worst vertex 2.000 m inside a setback; runs 2297.641 | 2323.409 | 2297.856 m²',
    ring: [
      [-2.144317, -15.982633],
      [20.894807, -12.501818],
      [20.992425, -13.147939],
      [56.357485, -7.804888],
      [48.799254, 42.222207],
      [-9.604931, 33.398342],
    ],
    d: [2, 1.2, 1.2, 6, 0, 6],
  },
  {
    id: '#534',
    note: 'worst vertex 1.075 m inside a setback; runs 1809.189 | 1809.913 | 1809.893 m²',
    ring: [
      [-69.807966, -37.860407],
      [-58.554432, -78.796493],
      [-11.017389, -65.728324],
      [-17.848436, -40.879568],
      [-18.084186, -40.944377],
      [-20.033445, -33.853711],
      [-19.797695, -33.788903],
      [-22.270923, -24.792238],
    ],
    d: [0, 3, 3, 6, 2, 3, 2, 0],
  },
  {
    id: '#1866',
    note: 'worst vertex 1.054 m inside a setback; runs 1618.150 | 1610.818 | 1618.144 m²',
    ring: [
      [-0.980557, 95.769976],
      [56.918763, 110.258919],
      [48.776572, 142.79596],
      [16.141095, 134.629136],
      [16.768647, 132.121373],
      [7.209429, 129.729238],
      [6.581877, 132.237001],
      [-9.122749, 128.307017],
    ],
    d: [2, 2, 2, 2, 2, 2, 2, 2],
  },
  {
    id: '#2166',
    note: 'worst vertex 0.028 m inside a setback; runs 1489.597 | 1489.597 m²',
    ring: [
      [91.052513, -59.077723],
      [97.70213, -69.401321],
      [96.419208, -70.227675],
      [98.392434, -73.291128],
      [99.675356, -72.464774],
      [118.802908, -102.160494],
      [76.508157, -129.403312],
      [48.757761, -86.320541],
    ],
    d: [6, 6, 6, 6, 6, 6, 6, 6],
  },
  {
    id: '#2670',
    note: 'worst vertex 6.000 m inside a setback; runs 1301.627 | 1236.535 | 1301.580 m²',
    ring: [
      [9.496642, -24.115887],
      [-2.821975, -23.1172],
      [-2.593173, -20.294965],
      [-4.208282, -20.164026],
      [-4.437084, -22.986261],
      [-38.272693, -20.243164],
      [-34.465485, 26.71805],
      [13.30385, 22.845326],
    ],
    d: [6, 6, 6, 6, 6, 6, 6, 6],
  },
  {
    id: '#3278',
    note: 'worst vertex 0.422 m inside a setback; runs 3578.505 | 3578.431 m²',
    ring: [
      [68.175653, -42.379706],
      [69.507952, -65.734685],
      [67.816401, -65.83118],
      [67.915387, -67.566393],
      [69.606938, -67.469897],
      [71.719761, -104.507341],
      [3.449023, -108.401886],
      [-0.095085, -46.274251],
    ],
    d: [3, 2, 0, 1.2, 2, 2, 0, 6],
  },
];

/**
 * Plot 467 from the validator's random compute sweep: edge 1 is a 0.76 m jog between near-parallel edges 0 and 2,
 * and the ordinary band (0, 9] gained a 1.96 m² piece lying on edge 2, which needs 2 m (ข้อ 50).
 */
export const PLOT_467: SiteInput = {
  plot: [
    [100.56057510772887, 13.737422828669702],
    [100.5604153097102, 13.737396906982244],
    [100.56041415155136, 13.737403644017846],
    [100.56023071625596, 13.737373888001873],
    [100.56028473825468, 13.737059640837858],
    [100.56062797156876, 13.737115318541287],
  ],
  roadEdges: [
    { edgeIndex: 4, roadName: 'Rd', widthM: 11.5, widthSource: 'user' },
    { edgeIndex: 5, roadName: 'Rd', widthM: 11.5, widthSource: 'user' },
  ],
  type: 'condo',
  stationDistanceM: null,
  insideZone: 'inside',
  disabledRules: ['reg33-setback', 'reg55-road-setback'],
};
