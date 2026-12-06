"use client";

import {
  createContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";

export const MosaicMotionContext = createContext({
  paused: false,
  toggle: () => {},
});

const tileColors = ["#ffd097", "#e59547", "#be7133", "#edaa62"];

type Tile = {
  x: number;
  y: number;
  direction: number;
  distance: number;
  color: string;
  turn: number;
  delay: number;
};

function tileGrid(width: number, height: number, size: number, travel: number) {
  // Match the background gradients' centered grid so each tile lifts from its own slot.
  const start = (length: number) => (((length - size) / 2) % size) - size;
  const tiles: Tile[] = [];
  let farthest = 0;
  let nearest = Infinity;

  for (let y = start(height), row = 0; y < height; y += size, row++) {
    for (let x = start(width), column = 0; x < width; x += size, column++) {
      const dx = x + size / 2 - width / 2;
      const dy = y + size / 2 - height * 0.47;
      const distance = Math.hypot(dx, dy);
      farthest = Math.max(farthest, distance);
      nearest = Math.min(nearest, distance);
      tiles.push({
        x,
        y,
        distance,
        direction: Math.atan2(dy, dx),
        color: tileColors[(row % 2) * 2 + (column % 2)],
        turn: (row + column) % 2 ? 1 : -1,
        delay: 0,
      });
    }
  }

  for (const tile of tiles) {
    tile.distance = (tile.distance - nearest) / Math.max(1, farthest - nearest);
    tile.delay = tile.distance * travel;
  }
  return tiles;
}

function paintTile(
  context: CanvasRenderingContext2D,
  tile: Tile,
  size: number,
  phase: number,
  strength: number,
) {
  const tilt = Math.sin(Math.PI * phase);
  const displacement = size * 0.34 * tilt;
  const light = tilt * strength * (1 - tile.distance * 0.28);
  const side = size - 2;
  const angle = tile.direction;

  context.save();
  context.globalAlpha = tilt * 0.8;
  context.fillStyle = "#130d09";
  context.fillRect(tile.x + 1, tile.y + 1, side, side);

  context.translate(
    tile.x + size / 2 + Math.cos(angle) * displacement,
    tile.y + size / 2 + Math.sin(angle) * displacement,
  );
  context.rotate(angle);
  context.scale(1 - tilt * 0.48, 1 + tilt * 0.06);
  context.rotate(-angle + tile.turn * tilt * 0.15);
  context.globalAlpha = light;
  context.fillStyle = tile.color;
  context.fillRect(-side / 2, -side / 2, side, side);
  context.globalAlpha = light * 0.65;
  context.fillStyle = "#ffe0b6";
  context.fillRect(-side / 2, -side / 2, side, 1.5);
  context.restore();
}

export default function MosaicMotion({ children }: { children: ReactNode }) {
  const [paused, setPaused] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const setPlayback = useRef<((pause: boolean) => void) | null>(null);
  const loop = usePathname() === "/";

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const surface = canvas;
    const painter = context;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const travel = loop ? 7400 : 4030;
    const tiltDuration = loop ? 1100 : 740;
    const duration = loop ? 9700 : travel + tiltDuration;
    let width = 0;
    let height = 0;
    let size = 40;
    let strength = 0;
    let tiles: Tile[] = [];
    let elapsed = 0;
    let previous: number | undefined;
    let frame = 0;
    let frozen = true;

    function draw() {
      painter.clearRect(0, 0, width, height);
      if (reducedMotion.matches) return;
      const time = loop ? elapsed % duration : elapsed;
      for (const tile of tiles) {
        const phase = (time - tile.delay) / tiltDuration;
        if (phase > 0 && phase < 1)
          paintTile(painter, tile, size, phase, strength);
      }
    }

    function animate(now: number) {
      frame = 0;
      elapsed += previous === undefined ? 0 : Math.min(now - previous, 64);
      previous = now;
      draw();
      if (loop || elapsed < duration)
        frame = window.requestAnimationFrame(animate);
    }

    function syncPlayback() {
      if (frozen || reducedMotion.matches) {
        window.cancelAnimationFrame(frame);
        frame = 0;
        previous = undefined;
        if (reducedMotion.matches) draw();
      } else if (!frame && (loop || elapsed < duration)) {
        frame = window.requestAnimationFrame(animate);
      }
    }

    function resize() {
      width = surface.clientWidth;
      height = surface.clientHeight;
      const style = window.getComputedStyle(surface);
      size = Number.parseFloat(style.getPropertyValue("--mosaic-tile")) || 40;
      strength =
        Number.parseFloat(style.getPropertyValue("--mosaic-pulse")) || 0.36;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      surface.width = Math.ceil(width * ratio);
      surface.height = Math.ceil(height * ratio);
      painter.setTransform(ratio, 0, 0, ratio, 0, 0);
      tiles = tileGrid(width, height, size, travel);
      draw();
    }

    setPlayback.current = (pause) => {
      frozen = pause;
      syncPlayback();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(surface);
    resize();
    reducedMotion.addEventListener("change", syncPlayback);

    return () => {
      observer.disconnect();
      reducedMotion.removeEventListener("change", syncPlayback);
      window.cancelAnimationFrame(frame);
      painter.clearRect(0, 0, width, height);
      setPlayback.current = null;
    };
  }, [loop]);

  useEffect(() => {
    setPlayback.current?.(paused);
  }, [loop, paused]);

  return (
    <MosaicMotionContext.Provider
      value={{ paused, toggle: () => setPaused((current) => !current) }}
    >
      <canvas ref={canvasRef} className="mosaic-wave" aria-hidden="true" />
      {children}
    </MosaicMotionContext.Provider>
  );
}
