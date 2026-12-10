"use client";

import { useEffect, useRef } from "react";
import CalmVideo from "./CalmVideo";
import ProtoGlobe from "./ProtoGlobe";
import s from "./ZoomWall.module.css";

const TILES: {
  area: string;
  src: string;
  alt: string;
  poster?: string;
  video?: boolean;
}[] = [
  { area: "a", src: "/nature/wildflower.jpg", alt: "A wildflower meadow in bloom" },
  { area: "b", src: "/nature/ocean.jpg", alt: "Turquoise water breaking over a reef" },
  { area: "c", src: "/nature/canopy.jpg", alt: "Sunlight through a green forest canopy" },
  {
    area: "d",
    src: "/nature/meadow.mp4",
    poster: "/nature/meadow-poster.jpg",
    alt: "Yellow flowers moving in the evening wind",
    video: true,
  },
  { area: "e", src: "/nature/autumn.jpg", alt: "Autumn leaves on a forest floor" },
  { area: "f", src: "/nature/moss.jpg", alt: "Moss growing over old stone" },
  { area: "g", src: "/nature/terrace.jpg", alt: "Terraced fields in the hills" },
  { area: "h", src: "/nature/cornflower.jpg", alt: "Blue cornflowers and red poppies" },
  { area: "i", src: "/nature/lake.jpg", alt: "A still mountain lake" },
  { area: "j", src: "/nature/blossom.jpg", alt: "Cherry blossom in spring" },
  { area: "k", src: "/nature/lavender.jpg", alt: "Rows of lavender in flower" },
  { area: "l", src: "/nature/poppies.jpg", alt: "A field of red poppies" },
  { area: "m", src: "/nature/dandelion.jpg", alt: "Dandelions in long grass" },
  { area: "n", src: "/nature/coast.jpg", alt: "A coastline seen from above" },
];

/**
 * The wall: proto Engine at the centre of everything it keeps. As the section
 * scrolls, the mosaic pulls back and more of the wall comes into frame.
 */
export default function ZoomWall() {
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const mosaicRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    const stage = stageRef.current;
    const mosaic = mosaicRef.current;
    if (!section || !stage || !mosaic) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let fit = 1;

    const measure = () => {
      const mw = mosaic.offsetWidth;
      const mh = mosaic.offsetHeight;
      const narrow = stage.clientWidth < 700;
      // Desktop: fit the whole wall with a margin. Phone: fill the height and
      // let the sides crop, so the wall reads as a full-bleed block.
      fit = narrow
        ? (stage.clientHeight * 0.94) / mh
        : Math.min(stage.clientWidth / mw, stage.clientHeight / mh) * 0.86;
    };

    const paint = () => {
      frame = 0;
      const total = section.offsetHeight - stage.clientHeight;
      const top = section.getBoundingClientRect().top;
      const p = total > 0 ? Math.min(1, Math.max(0, -top / total)) : 1;
      const eased = p * p * (3 - 2 * p);
      const narrow = stage.clientWidth < 700;
      const range = narrow ? 1.12 - 0.12 * eased : 1.85 - 0.85 * eased;
      const scale = reduced.matches ? fit : fit * range;
      mosaic.style.setProperty("--z", scale.toFixed(4));
    };

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const onResize = () => {
      measure();
      paint();
    };

    measure();
    paint();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <section
      ref={sectionRef}
      className={s.section}
      aria-label="proto Engine, surrounded by nature"
    >
      <div ref={stageRef} className={s.stage}>
        <div ref={mosaicRef} className={s.mosaic}>
          {TILES.map((tile) => (
            <div key={tile.area} className={s.tile} style={{ gridArea: tile.area }}>
              {tile.video ? (
                <CalmVideo className={s.media} src={tile.src} poster={tile.poster ?? ""} />
              ) : (
                <img
                  className={s.media}
                  src={tile.src}
                  alt={tile.alt}
                  loading="lazy"
                  decoding="async"
                />
              )}
            </div>
          ))}

          <div className={s.logo}>
            <ProtoGlobe />
          </div>
        </div>
      </div>
    </section>
  );
}
