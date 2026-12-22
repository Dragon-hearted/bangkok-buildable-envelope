// A stand-in for Google's Photorealistic 3D Tiles, for e2e/photoreal.spec.ts: a 3D Tiles 1.0 root tileset with two
// glb tiles (a ground slab and a few boxes each) around the start view, so no request reaches Google. Each glb sets
// asset.copyright, which the app turns into the attribution line.

// Node's Buffer (route.fulfill wants one); declared here because @types/node is not an approved dependency.
declare const Buffer: { from(data: Uint8Array): Uint8Array };

type LonLat = [number, number];
type V3 = [number, number, number];

/** The start view's centre (src/map/MapView.tsx). */
export const FIXTURE_ORIGIN: LonLat = [100.5648, 13.7316];
/**
 * Google's tiles carry ellipsoid heights: Bangkok's ground, about 1 m above sea level, is near -30 m (the EGM2008
 * geoid is -31.242 m here). The app lifts the tiles by 31.242 m, so this ground lands at about +1 m.
 */
const GROUND_ELLIPSOID_M = -30.2;
export const SESSION = 'fixture-session';

export const TILES = {
  a: { file: 'tile-a.glb', copyright: 'Google; Fixture Imagery A' },
  b: { file: 'tile-b.glb', copyright: 'Fixture Imagery B; Google' },
} as const;
/** Google counted twice, then each fixture source once (equal counts go alphabetically). */
export const EXPECTED_ATTRIBUTION = 'Google; Fixture Imagery A; Fixture Imagery B';

/** The east-north-up frame at a point, as a column-major 4x4 (3D Tiles `transform`), on the WGS84 ellipsoid. */
function enuToEcef([lon, lat]: LonLat, h: number): number[] {
  const a = 6378137;
  const e2 = 6.69437999014e-3;
  const λ = (lon * Math.PI) / 180;
  const φ = (lat * Math.PI) / 180;
  const n = a / Math.sqrt(1 - e2 * Math.sin(φ) ** 2);
  const origin: V3 = [(n + h) * Math.cos(φ) * Math.cos(λ), (n + h) * Math.cos(φ) * Math.sin(λ), (n * (1 - e2) + h) * Math.sin(φ)];
  const east: V3 = [-Math.sin(λ), Math.cos(λ), 0];
  const north: V3 = [-Math.sin(φ) * Math.cos(λ), -Math.sin(φ) * Math.sin(λ), Math.cos(φ)];
  const up: V3 = [Math.cos(φ) * Math.cos(λ), Math.cos(φ) * Math.sin(λ), Math.sin(φ)];
  return [...east, 0, ...north, 0, ...up, 0, ...origin, 1];
}

const box = (centre: V3, half: V3) => ({ box: [...centre, half[0], 0, 0, 0, half[1], 0, 0, 0, half[2]] });

/**
 * The root tileset: no content of its own, two leaf tiles side by side (west a, east b), 800 m x 800 m in all. With
 * content: false the two tiles have nothing to draw (a valid tileset that never yields a tile, for the load timeout).
 */
export function fixtureTileset({ content = true } = {}) {
  const tile = (file: string) => (content ? { content: { uri: `${file}?session=${SESSION}` } } : {});
  return {
    asset: { version: '1.0' },
    geometricError: 400,
    root: {
      transform: enuToEcef(FIXTURE_ORIGIN, GROUND_ELLIPSOID_M),
      boundingVolume: box([0, 0, 60], [400, 400, 70]),
      geometricError: 200,
      refine: 'REPLACE',
      children: [
        { boundingVolume: box([-200, 0, 60], [200, 400, 70]), geometricError: 0, ...tile(TILES.a.file) },
        { boundingVolume: box([200, 0, 60], [200, 400, 70]), geometricError: 0, ...tile(TILES.b.file) },
      ],
    },
  };
}

interface Part {
  colour: [number, number, number];
  positions: number[];
  normals: number[];
  indices: number[];
}

/**
 * A box in east-north-up metres (x0..x1 east, y0..y1 north, 0..height up), written in glTF's y-up axes
 * (glTF x, y, z = east, up, south), as 3D Tiles expects of glTF content.
 */
function cuboid([x0, y0, x1, y1]: [number, number, number, number], height: number, colour: Part['colour']): Part {
  const gl = (e: number, n: number, u: number) => [e, u, -n];
  const faces: { normal: V3; corners: V3[] }[] = [
    { normal: [0, 0, 1], corners: [[x0, y0, height], [x1, y0, height], [x1, y1, height], [x0, y1, height]] },
    { normal: [0, -1, 0], corners: [[x0, y0, 0], [x1, y0, 0], [x1, y0, height], [x0, y0, height]] },
    { normal: [1, 0, 0], corners: [[x1, y0, 0], [x1, y1, 0], [x1, y1, height], [x1, y0, height]] },
    { normal: [0, 1, 0], corners: [[x1, y1, 0], [x0, y1, 0], [x0, y1, height], [x1, y1, height]] },
    { normal: [-1, 0, 0], corners: [[x0, y1, 0], [x0, y0, 0], [x0, y0, height], [x0, y1, height]] },
  ];
  const part: Part = { colour, positions: [], normals: [], indices: [] };
  for (const { normal, corners } of faces) {
    const base = part.positions.length / 3;
    for (const [e, n, u] of corners) {
      part.positions.push(...gl(e, n, u));
      part.normals.push(...gl(...normal));
    }
    part.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return part;
}

/** A tile: a 2 m ground slab over its half of the area, and boxes standing on it. */
function tileParts(side: 'a' | 'b'): Part[] {
  const sign = side === 'a' ? -1 : 1;
  const x = (e: number) => sign * e;
  const ground: Part['colour'] = side === 'a' ? [0.55, 0.62, 0.5] : [0.62, 0.6, 0.52];
  const building: Part['colour'] = [0.78, 0.76, 0.72];
  const slab = cuboid([Math.min(0, x(400)), -400, Math.max(0, x(400)), 400], 1, ground);
  const towers = [
    cuboid([Math.min(x(120), x(170)), 60, Math.max(x(120), x(170)), 110], 60, building),
    cuboid([Math.min(x(220), x(300)), -160, Math.max(x(220), x(300)), -100], 95, building),
  ];
  return [slab, ...towers];
}

/**
 * A busy tile, for judging our layers over real-looking imagery: dark asphalt with a dense grid of roofs in
 * high-contrast roof colours (white, greys, terracotta, blue, beige, green, near-black), 4 to 45 m tall. Generated
 * in code from a fixed seed, so every run draws the same city. One part per colour.
 */
function busyParts(side: 'a' | 'b'): Part[] {
  const sign = side === 'a' ? -1 : 1;
  const roofs: Part['colour'][] = [
    [0.95, 0.95, 0.93],
    [0.74, 0.74, 0.74],
    [0.32, 0.32, 0.34],
    [0.72, 0.33, 0.2],
    [0.25, 0.36, 0.72],
    [0.86, 0.76, 0.56],
    [0.2, 0.42, 0.18],
    [0.1, 0.1, 0.11],
  ];
  const parts: Part[] = roofs.map((colour) => ({ colour, positions: [], normals: [], indices: [] }));
  let seed = side === 'a' ? 7 : 11;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const pitch = 18;
  for (let e = 2; e + 16 <= 400; e += pitch) {
    for (let n = -398; n + 16 <= 398; n += pitch) {
      const w = 8 + random() * 8;
      const d = 8 + random() * 8;
      const height = 4 + random() ** 2 * 41;
      const box = cuboid([Math.min(sign * e, sign * (e + w)), n, Math.max(sign * e, sign * (e + w)), n + d], height, [0, 0, 0]);
      const part = parts[Math.floor(random() * parts.length)];
      const base = part.positions.length / 3;
      part.positions.push(...box.positions);
      part.normals.push(...box.normals);
      part.indices.push(...box.indices.map((i) => i + base));
    }
  }
  const asphalt = cuboid([Math.min(0, sign * 400), -400, Math.max(0, sign * 400), 400], 0.5, [0.2, 0.2, 0.22]);
  return [asphalt, ...parts];
}

/** A binary glTF 2.0 file of the parts, one primitive and material each, with asset.copyright set. */
function glb(parts: Part[], copyright: string): Uint8Array {
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const bufferViews: object[] = [];
  const accessors: object[] = [];
  const view = (bytes: Uint8Array, target: number) => {
    const padded = new Uint8Array(Math.ceil(bytes.byteLength / 4) * 4);
    padded.set(bytes);
    chunks.push(padded);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength, target });
    offset += padded.byteLength;
    return bufferViews.length - 1;
  };
  const vec3 = (values: number[]) => {
    const min = [0, 1, 2].map((k) => Math.min(...values.filter((_, i) => i % 3 === k)));
    const max = [0, 1, 2].map((k) => Math.max(...values.filter((_, i) => i % 3 === k)));
    const bufferView = view(new Uint8Array(new Float32Array(values).buffer), 34962);
    accessors.push({ bufferView, componentType: 5126, count: values.length / 3, type: 'VEC3', min, max });
    return accessors.length - 1;
  };
  const primitives = parts.map((p, material) => {
    const POSITION = vec3(p.positions);
    const NORMAL = vec3(p.normals);
    const bufferView = view(new Uint8Array(new Uint16Array(p.indices).buffer), 34963);
    accessors.push({ bufferView, componentType: 5123, count: p.indices.length, type: 'SCALAR' });
    return { attributes: { POSITION, NORMAL }, indices: accessors.length - 1, material };
  });
  const json = {
    asset: { version: '2.0', copyright, generator: 'e2e/fixtures/photorealTiles.ts' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives }],
    materials: parts.map((p) => ({
      pbrMetallicRoughness: { baseColorFactor: [...p.colour, 1], metallicFactor: 0, roughnessFactor: 1 },
      doubleSided: true,
    })),
    accessors,
    bufferViews,
    buffers: [{ byteLength: offset }],
  };

  const text = new TextEncoder().encode(JSON.stringify(json));
  const jsonChunk = new Uint8Array(Math.ceil(text.byteLength / 4) * 4).fill(0x20);
  jsonChunk.set(text);
  const total = 12 + 8 + jsonChunk.byteLength + 8 + offset;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); // 'glTF'
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonChunk.byteLength, true);
  dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
  out.set(jsonChunk, 20);
  let at = 20 + jsonChunk.byteLength;
  dv.setUint32(at, offset, true);
  dv.setUint32(at + 4, 0x004e4942, true); // 'BIN\0'
  at += 8;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

/** The glb for tile a or b, as a Buffer for route.fulfill; copyright replaces the tile's own (TILES); busy draws a dense city. */
export function fixtureTile(side: 'a' | 'b', copyright: string = TILES[side].copyright, { busy = false } = {}): Uint8Array {
  return Buffer.from(glb(busy ? busyParts(side) : tileParts(side), copyright));
}

/** A tile that is not a usable glb: cut short after its header (truncated), or not a glb at all (garbage). */
export function corruptTile(kind: 'truncated' | 'garbage'): Uint8Array {
  if (kind === 'truncated') return Buffer.from(glb(tileParts('a'), TILES.a.copyright).slice(0, 64));
  return Buffer.from(new TextEncoder().encode('this is not a glb file, just some text in its place'));
}
