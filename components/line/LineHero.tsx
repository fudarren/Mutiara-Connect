"use client";

import { useEffect, useRef, useState } from "react";
import type { Position } from "geojson";
import type { LineScene } from "./lineScene";

const noWorks: Position[] = [];

/** Page heading over a 3D model of the line. The page still works if the model cannot be shown. */
export function LineHero({ children, station = null, works = noWorks, compact = false }: {
  children: React.ReactNode;
  /** Name of the station the train should go to. Without one it travels along the line. */
  station?: string | null;
  works?: Position[];
  compact?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const [scene, setScene] = useState<LineScene | null>(null);
  const [animated, setAnimated] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    let active = true;
    let created: LineScene | null = null;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // three.js is large, so it loads after the page is readable.
    void import("./lineScene").then(async ({ createLineScene }) => {
      if (!active || !canvasRef.current || !labelRef.current) return;
      created = createLineScene(canvasRef.current, labelRef.current, still);
      await created.ready;
      if (!active) return;
      setScene(created);
      setAnimated(!still);
    }).catch((error) => console.warn("The 3D line cannot be shown.", error));
    return () => {
      active = false;
      created?.dispose();
      // Next.js keeps hidden pages, so returning here starts a new scene on the same canvas.
      setScene(null);
    };
  }, []);

  useEffect(() => scene?.setTarget(station), [scene, station]);
  useEffect(() => scene?.setWorks(works), [scene, works]);
  useEffect(() => {
    if (animated) scene?.setPaused(paused);
  }, [scene, animated, paused]);

  return (
    <section className={`relative isolate overflow-hidden bg-[#dcebea] text-[#1b2b33] ${compact ? "h-[380px] sm:h-[340px]" : "h-[600px] sm:h-[clamp(620px,72vh,900px)]"}`}>
      <div aria-hidden="true" className={`absolute inset-0 -z-10 transition-opacity duration-700 motion-reduce:transition-none ${scene ? "opacity-100" : "opacity-0"}`}>
        <canvas ref={canvasRef} className="absolute inset-0 size-full" />
        <span className="absolute inset-x-0 top-0 h-3/4 bg-linear-to-b from-[#dcebea] via-[#dcebea]/80 to-transparent sm:h-1/2 sm:via-[#dcebea]/40" />
        <span className="absolute inset-y-0 left-0 hidden w-3/5 bg-linear-to-r from-[#dcebea]/95 via-[#dcebea]/75 to-transparent sm:block" />
        <span ref={labelRef} className="absolute left-0 top-0 whitespace-nowrap rounded-md bg-[#1d3d67] px-2.5 py-1 text-[13px] font-medium text-white opacity-0" />
      </div>
      <div className="mx-auto w-full max-w-[max(1440px,min(74vw,1900px))] px-4 pt-7 sm:px-6 sm:pt-10">{children}</div>
      {scene && (
        <div className="absolute inset-x-0 bottom-0 mx-auto flex w-full max-w-[max(1440px,min(74vw,1900px))] items-center gap-2 px-4 pb-3 text-[13px] text-[#1b2b33] sm:px-6">
          <span className="rounded-md bg-white/85 px-2.5 py-1.5">{works.length > 0 && <><span aria-hidden="true" className="mr-1.5 inline-block size-2 rounded-full bg-[#e08a1e]" />Current works </>}{works.length === 0 && "3D illustration"}</span>
          {animated && <button type="button" onClick={() => setPaused((current) => !current)} className="h-8 shrink-0 whitespace-nowrap rounded-md bg-white/85 px-3 font-medium transition-colors hover:bg-white">{paused ? "Play" : "Pause"}<span className="sr-only"> animation</span></button>}
        </div>
      )}
    </section>
  );
}
