"use client";

import { useEffect, useRef, useState } from "react";
import ChatDemo from "./ChatDemo";

const LOOPS = [
  {
    variant: "file" as const,
    n: "01",
    title: "It files the work.",
    body: "Say what you want in one sentence. Typecode creates the project, breaks it into a handful of requests, and gives every one a file or folder to land in.",
  },
  {
    variant: "build" as const,
    n: "02",
    title: "Then it builds it.",
    body: "An agent works inside a real folder on your machine: writing files, running the checks, and fixing what fails. You see each step as it happens.",
  },
  {
    variant: "keep" as const,
    n: "03",
    title: "And keeps it.",
    body: "A tester has to pass before the work is done. Then it’s committed to real git history, so the next request starts from something that exists.",
  },
];

/** Only one panel animates at a time. Each row has its own scroll threshold:
 *  it becomes active when its top crosses that fraction of the viewport. The
 *  active row plays; earlier rows finish instantly; later rows wait with their
 *  prompt. */
const THRESHOLDS = [0.35, 0.4, 0.45];
export default function AgentLoops() {
  const rows = useRef<Array<HTMLElement | null>>([]);
  const activeRef = useRef(-1);
  const [active, setActive] = useState(-1);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      let next = -1;
      rows.current.forEach((el, i) => {
        if (!el) return;
        const top = el.getBoundingClientRect().top;
        const line = window.innerHeight * (THRESHOLDS[i] ?? 0.35);
        if (top <= line) next = i;
      });
      if (next > activeRef.current) {
        activeRef.current = next;
        setActive(next);
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section className="loop" id="how">
      <div className="wrap">
        <div className="loop-head" data-reveal>
          <span className="loop-kicker">the loop</span>
          <h2>
            A chat that <em>ships.</em>
          </h2>
        </div>

        <div className="loop-rows">
          {LOOPS.map((loop, i) => (
            <article
              className="loop-row"
              key={loop.variant}
              ref={(el) => {
                rows.current[i] = el;
              }}
            >
              <div className="loop-demo">
                <ChatDemo
                  variant={loop.variant}
                  state={i < active ? "done" : i === active ? "playing" : "waiting"}
                />
              </div>
              <div className="loop-copy">
                <span className="loop-num">{loop.n}</span>
                <h3>{loop.title}</h3>
                <p>{loop.body}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
