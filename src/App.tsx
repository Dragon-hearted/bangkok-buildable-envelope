import { useCallback, useEffect, useRef, useState } from 'react';
import type { LonLat } from './core/geo/projection';
import MapView from './map/MapView';
import type { PlotDraw } from './map/plotDraw';
import PlotPanel from './ui/PlotPanel';

export default function App() {
  const [plot, setPlot] = useState<LonLat[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draw, setDraw] = useState<PlotDraw | null>(null);

  // getPlot must see the newest ring before React has re-rendered.
  const latest = useRef<LonLat[] | null>(null);
  const onPlot = useCallback((ring: LonLat[] | null) => {
    latest.current = ring;
    setPlot(ring);
  }, []);

  useEffect(() => {
    if (!draw) return;
    window.__site = { setPlot: draw.setPlot, getPlot: () => latest.current };
    return () => {
      delete window.__site;
    };
  }, [draw]);

  return (
    <>
      <MapView onReady={setDraw} onPlot={onPlot} onError={setError} />
      <PlotPanel plot={plot} error={error} ready={draw !== null} onDraw={() => draw?.startDraw()} />
    </>
  );
}
