import { Map, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useEffect, useRef } from 'react';
import { createPlotDraw, type PlotDraw, type PlotEvents } from './plotDraw';

// MapLibre cannot locate its own worker file once Vite has bundled it.
setWorkerUrl(workerUrl);

const STYLE = 'https://tiles.openfreemap.org/styles/liberty';

interface Props extends PlotEvents {
  onReady(draw: PlotDraw | null): void;
}

/** Full-screen 3D map of Asok / Phrom Phong. The callbacks must be stable. */
export default function MapView({ onReady, onPlot, onError }: Props) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const map = new Map({
      container: container.current!,
      style: STYLE,
      center: [100.565, 13.732],
      zoom: 16,
      pitch: 60,
      bearing: -15,
    });
    map.addControl(new NavigationControl({ visualizePitch: true }), 'top-right');

    let draw: PlotDraw | undefined;
    map.once('load', () => {
      draw = createPlotDraw(map, { onPlot, onError });
      onReady(draw);
    });

    return () => {
      onReady(null);
      draw?.destroy();
      map.remove();
    };
  }, [onReady, onPlot, onError]);

  return <div ref={container} className="map" />;
}
