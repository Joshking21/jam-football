// Settings > Graphics > Show FPS Counter: frames per second, in the club and in 3D matches (any screen but the title).
import React, { useEffect, useState } from 'react';
import { useStore } from '@/state/store';

export const FpsCounter: React.FC = () => {
  const on = useStore((s) => s.settings.fps);
  const screen = useStore((s) => s.screen);
  const [fps, setFps] = useState(0);
  const active = on && screen !== 'title';

  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let frames = 0;
    let last = performance.now();
    const tick = (now: number) => {
      frames++;
      if (now - last >= 500) {
        setFps(Math.round((frames * 1000) / (now - last)));
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active]);

  if (!active) return null;
  return (
    <div className="fps-counter" aria-hidden>
      {fps} <span>FPS</span>
    </div>
  );
};
