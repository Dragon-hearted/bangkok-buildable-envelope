// Google Photorealistic 3D Tiles behind the MapLibre map, through deck.gl's MapboxOverlay in its non-interleaved
// mode: deck.gl draws the tiles on its own canvas, placed under MapLibre's canvas, and MapLibre draws the plot, the
// envelope, the massing and every 2D layer on top (its background is hidden, so its canvas is clear elsewhere).
// Interleaved mode is not used: deck.gl 9.4.3 reads map.transform there, which maplibre-gl 6 removed. This mode only
// uses MapLibre's public camera API. Loaded with import() only when the view is turned on (src/map/photoreal.ts).
// Follows deck.gl's Google 3D Tiles example (Tile3DLayer, attributions from each tile's glTF asset.copyright).
import { WebMercatorViewport, type Deck } from '@deck.gl/core';
import { Tile3DLayer, type Tile3DLayerProps } from '@deck.gl/geo-layers';
import { MapboxOverlay } from '@deck.gl/mapbox';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { PhotorealCallbacks, PhotorealSession } from './photoreal';
import { usableTileset } from './photorealTileset';
// Google's tiles are Draco-compressed glTF. loaders.gl would fetch its Draco worker from unpkg.com and the decoder
// from www.gstatic.com; these are the files @loaders.gl/draco 4.5.5 ships instead (its worker, and the Draco 1.5.5
// decoder in dist/libs), emitted by Vite unchanged with hashed names. Only their URLs are in this lazy chunk; the
// browser fetches the files when the first Draco tile arrives. The decoder files are not in the package's exports,
// hence the path. @loaders.gl/draco is not in package.json: it comes with @loaders.gl/3d-tiles, so check these
// three files (and their licences, public/third-party-licenses.txt) on any loaders.gl upgrade.
import dracoWorkerUrl from '@loaders.gl/draco/draco-worker.js?url';
import dracoDecoderWasmUrl from '../../node_modules/@loaders.gl/draco/dist/libs/draco_decoder.wasm?url';
import dracoWrapperUrl from '../../node_modules/@loaders.gl/draco/dist/libs/draco_wasm_wrapper.js?url';

const ROOT = 'https://tile.googleapis.com/v1/3dtiles/root.json';

/**
 * Google's tiles carry WGS84 ellipsoid heights; MapLibre's ground (and our envelope base) is z = 0, sea level. The
 * EGM2008 geoid is 31.242 m below the ellipsoid at the start view [100.5648, 13.7316] (GeographicLib GeoidEval), so
 * the tiles are lifted by that much along the local vertical. It changes by centimetres across the zone.
 */
const SITE: [number, number] = [100.5648, 13.7316];
const GEOID_M = 31.242;

type Tileset3D = Parameters<NonNullable<Tile3DLayerProps['onTilesetLoad']>>[0];
type Tile3D = Parameters<NonNullable<Tile3DLayerProps['onTileLoad']>>[0];

/** The local vertical (ellipsoid normal) at lon/lat, in Earth-centred coordinates. */
function up([lon, lat]: [number, number]): [number, number, number] {
  const λ = (lon * Math.PI) / 180;
  const φ = (lat * Math.PI) / 180;
  return [Math.cos(φ) * Math.cos(λ), Math.cos(φ) * Math.sin(λ), Math.sin(φ)];
}

/** Never settles: a request that failed (or outlived the view) goes no further into loaders.gl. */
const never = () => new Promise<never>(() => {});

interface Options extends PhotorealCallbacks {
  key: string;
}

export interface PhotorealLayerSession extends PhotorealSession {
  /** Where deck.gl draws a lon/lat point at ground level, in page pixels (null before its first frame). */
  project(p: [number, number]): [number, number] | null;
}

export function startPhotorealLayer(map: MapLibreMap, { key, onTile, onCopyrights, onFail }: Options): PhotorealLayerSession {
  let stopped = false;
  // Report once, after the current call stack (deck.gl may be mid-render), so the overlay is never torn down from
  // inside deck.gl's own loop.
  const fail = (reason: string) => {
    if (stopped) return;
    stopped = true;
    setTimeout(() => onFail(reason), 0);
  };

  // Every root and tile request goes through here: a refusal (403, 429, ...), a network error or an unusable
  // tileset JSON ends the view with a plain reason, and loaders.gl never sees it, so it neither logs the URL (it holds
  // the key) nor throws.
  const fetchTile = async (url: string, init?: RequestInit): Promise<Response> => {
    if (stopped) return never();
    let response: Response;
    try {
      response = await fetch(url, init);
    } catch {
      fail('network error');
      return never();
    }
    if (stopped) return never();
    if (!response.ok) {
      fail(`Google returned ${response.status}`);
      return never();
    }
    const path = new URL(url).pathname;
    if (path.endsWith('.json')) {
      // The root tileset, or one a tile points to. Read a copy: loaders.gl takes the original, whose url gives the
      // base path and the key for every tile.
      const json: unknown = await response
        .clone()
        .json()
        .catch(() => null);
      if (stopped) return never();
      if (!usableTileset(json, path.endsWith('/v1/3dtiles/root.json'))) {
        fail('the tiles could not be read');
        return never();
      }
    }
    return response;
  };

  /** The map's camera as a deck.gl viewport, from MapLibre's public API (the same view state MapboxOverlay syncs). */
  const mapViewport = () => {
    const { lng, lat } = map.getCenter();
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    return new WebMercatorViewport({
      id: 'mapbox',
      width,
      height,
      longitude: lng,
      latitude: lat,
      zoom: map.getZoom(),
      pitch: map.getPitch(),
      bearing: map.getBearing(),
      padding: map.getPadding(),
    });
  };

  let loaded: Tileset3D | null = null;
  const tiles = new Tile3DLayer({
    id: 'photoreal-google-3d-tiles',
    data: `${ROOT}?key=${encodeURIComponent(key)}`,
    loadOptions: {
      core: { fetch: fetchTile },
      // Self-hosted Draco (see the imports): the worker, and the decoder it loads by these names. 'wasm' keeps
      // loaders.gl off its asm.js fallback, which only exists on the CDN.
      draco: { decoderType: 'wasm', workerUrl: dracoWorkerUrl },
      modules: { 'draco_wasm_wrapper.js': dracoWrapperUrl, 'draco_decoder.wasm': dracoDecoderWasmUrl },
      tileset: {
        // Google's rule: the data attributions of every tile in view, updated as tiles load and the camera moves.
        onTraversalComplete(selected: Tile3D[]) {
          if (!stopped) onCopyrights(selected.map((t) => t.content?.gltf?.asset?.copyright as string | undefined));
          return selected;
        },
      },
    },
    onTilesetLoad(tileset: Tileset3D) {
      loaded = tileset;
      // Lift the city from the ellipsoid to sea level (see GEOID_M). Without a modelMatrix option, loaders.gl hands
      // every Tileset3D one shared, module-level default matrix: changing it in place lifted each later switch-on
      // again. So the tileset gets its own matrix, and the shared one is never touched. selectTiles builds the tiles
      // it draws (one tree per viewport) from this matrix, after this callback.
      tileset.modelMatrix = tileset.modelMatrix
        .clone()
        .identity()
        .translate(up(SITE).map((c) => c * GEOID_M));
      // loaders.gl would console.error the tile URL, key included; end the view instead.
      tileset._onTileLoadError = () => fail('the tiles could not be read');
      // Tile3DLayer traverses the tileset when the camera changes, so a root that arrives while the camera stands
      // still could wait for the user to move the map. Select the first tiles now, for the camera as it is; once a
      // tile loads, Tile3DLayer carries on with its own viewports.
      void tileset.selectTiles(mapViewport());
    },
    onTileLoad(tile: Tile3D) {
      if (!stopped && tile.content?.gltf) onTile();
    },
  });

  const overlay = new MapboxOverlay({
    interleaved: false,
    layers: [tiles],
    // deck.gl's default logs the error; a broken layer ends the view instead.
    onError: () => fail('the 3D view failed'),
  });

  // onAdd and onRemove are called directly, as map.addControl would, so deck.gl's canvas can go under MapLibre's
  // (a control would sit above the map); onRemove removes the canvas, its map listeners and the deck.gl instance.
  const deckCanvas = overlay.onAdd(map);
  map.getContainer().insertBefore(deckCanvas, map.getCanvasContainer());

  return {
    stop() {
      stopped = true;
      overlay.onRemove();
    },
    lift() {
      // Test hook only, read and not changed: what reaches the tiles drawn now. Each one's computed transform less
      // the product of its own and its parents' transforms; the model matrix is a pure translation, so the
      // difference is the lift.
      return (loaded?.selectedTiles ?? []).map((tile) => {
        let own = tile.transform.clone();
        for (let p = tile.parent; p; p = p.parent) own = p.transform.clone().multiplyRight(own);
        const c = tile.computedTransform;
        return Math.hypot(c[12] - own[12], c[13] - own[13], c[14] - own[14]);
      });
    },
    project([lon, lat]) {
      // Test hook only (e2e/photoreal.spec.ts): MapboxOverlay keeps its Deck private; this reads it, nothing more.
      const deck = (overlay as unknown as { _deck?: Deck })._deck;
      const viewport = deck?.isInitialized ? deck.getViewports()[0] : undefined;
      if (!viewport) return null;
      const [x, y] = viewport.project([lon, lat, 0]);
      const rect = map.getContainer().getBoundingClientRect();
      return [rect.left + x, rect.top + y];
    },
  };
}
