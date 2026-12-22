// The check photorealLayer.ts runs on every tileset JSON from Google before loaders.gl sees it. Kept apart from
// deck.gl so it can be unit-tested (src/map/photoreal.test.ts); it ships in the lazy photoreal chunk only.

interface TileHeader {
  boundingVolume?: { box?: unknown; region?: unknown; sphere?: unknown };
  content?: { uri?: unknown; url?: unknown };
  children?: unknown;
}

const isNumbers = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every((x) => Number.isFinite(x));

/** A bounding volume loaders.gl can build: a box (12 numbers), a region (6) or a sphere (4). */
function usableVolume(v: TileHeader['boundingVolume']): boolean {
  return Boolean(v && (isNumbers(v.box, 12) || isNumbers(v.region, 6) || isNumbers(v.sphere, 4)));
}

/**
 * Whether loaders.gl's Tileset3D can take a tileset JSON (the root, or one a tile points to): it builds every tile
 * of the file at once and throws, uncaught, on a tile without a usable bounding volume. The top-level root (isRoot)
 * must also carry a 3D Tiles version and lead somewhere: content of its own or at least one child.
 */
export function usableTileset(json: unknown, isRoot: boolean): boolean {
  const t = json as { asset?: { version?: unknown }; root?: TileHeader } | null;
  if (!t || typeof t !== 'object') return false;
  const root = t.root;
  if (!root || typeof root !== 'object') return false;
  if (isRoot) {
    if (!['0.0', '1.0', '1.1'].includes(String(t.asset?.version))) return false;
    const hasContent = typeof root.content?.uri === 'string' || typeof root.content?.url === 'string';
    if (!hasContent && !(Array.isArray(root.children) && root.children.length > 0)) return false;
  }
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const tile = stack.pop() as TileHeader | null;
    if (!tile || typeof tile !== 'object' || !usableVolume(tile.boundingVolume)) return false;
    if (tile.children === undefined) continue;
    if (!Array.isArray(tile.children)) return false;
    stack.push(...(tile.children as unknown[]));
  }
  return true;
}
