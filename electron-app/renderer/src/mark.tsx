import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import MetallicPaint from '../../../web/components/reactbits/MetallicPaint/MetallicPaint';
import '../../../web/components/reactbits/MetallicPaint/MetallicPaint.css';

/** An isometric cube, drawn as nine wires and nothing else. */
const CUBE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <g fill="none" stroke="#ffffff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M9 83 53 83 53 39 9 39 Z"/>
    <path d="M9 39 47.11 17 91.11 17 53 39"/>
    <path d="M53 39 91.11 17 91.11 61 53 83"/>
  </g>
</svg>`;

const params = new URLSearchParams(location.search);
const num = (k: string, d: number) => (params.has(k) ? Number(params.get(k)) : d);

/** The shader masks by brightness, so the wires are rasterised white. */
function rasterise(size = 640): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, size, size);
      resolve(canvas.toDataURL('image/png'));
    };
    img.src = `data:image/svg+xml;base64,${btoa(CUBE)}`;
  });
}

function Mark() {
  const [source, setSource] = useState<string | null>(null);
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'dark');

  useEffect(() => {
    let alive = true;
    void rasterise().then((url) => {
      if (alive) setSource(url);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const obs = new MutationObserver(() => setTheme(document.documentElement.dataset.theme || 'dark'));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);

  // The rim that makes letters sit on paper darkens a thin wireframe end to
  // end, so the cube wants no rim on the dark theme and a rim on the light one.
  const light = params.has('light') ? params.get('light') !== '0' : theme === 'light';

  return (
    <div className="brand-mark" role="img" aria-label="proto Engine">
      {source ? (
        <MetallicPaint
          imageSrc={source}
          color={params.get('color') ?? '#eef2f8'}
          backgroundColor="transparent"
          lightMode={light}
          density={num('density', 0.48)}
          softness={num('softness', 0.10)}
          dispersion={num('dispersion', 0.3)}
          angle={num('angle', 38)}
          speed={0.24}
          scale={num('scale', 0.94)}
          mouseTilt={0.4}
          dpr={2}
        />
      ) : null}
    </div>
  );
}

createRoot(document.getElementById('mark-root')!).render(<Mark />);
