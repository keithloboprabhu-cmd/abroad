"use client";

import { memo, useEffect, useRef, useState } from "react";
import { motion as motionTokens } from "@/design/tokens";

const STEP_MS = motionTokens.duration.flap * 2 + 8;
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DIGITS = "0123456789";

/** A few characters to riffle through on the way to the target, like a real board. */
function riffle(target: string): string[] {
  const pool = DIGITS.includes(target) ? DIGITS : LETTERS;
  const count = target === " " ? 1 : 2 + Math.floor(Math.random() * 2);
  return Array.from({ length: count }, () => pool[Math.floor(Math.random() * pool.length)]);
}

interface FlapProps {
  char: string;
  /** Delay before this cell starts flipping, in ms. */
  delay: number;
}

/**
 * One split-flap cell. The top half of the new character sits behind a leaf
 * showing the old one; the leaf falls, then the new bottom half swings up.
 */
const Flap = memo(function Flap({ char, delay }: FlapProps) {
  const [face, setFace] = useState({ from: char, to: char, n: 0 });
  const shown = useRef(char);

  useEffect(() => {
    if (shown.current === char) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const steps = reduced ? [char] : [...riffle(char), char];
    let i = 0;
    let timer = 0;
    const tick = () => {
      const next = steps[i++];
      const prev = shown.current;
      shown.current = next;
      setFace((f) => ({ from: prev, to: next, n: f.n + 1 }));
      if (i < steps.length) timer = window.setTimeout(tick, STEP_MS);
    };
    timer = window.setTimeout(tick, reduced ? 0 : delay);
    return () => window.clearTimeout(timer);
  }, [char, delay]);

  return (
    <span className="flap">
      <span className="flap-half flap-top">
        <span>{face.to}</span>
      </span>
      <span className="flap-half flap-bottom">
        <span>{face.from}</span>
      </span>
      {face.n > 0 && (
        <>
          <span key={`a${face.n}`} className="flap-half flap-top flap-leaf-down">
            <span>{face.from}</span>
          </span>
          <span key={`b${face.n}`} className="flap-half flap-bottom flap-leaf-up">
            <span>{face.to}</span>
          </span>
        </>
      )}
    </span>
  );
});

interface SplitFlapProps {
  /** Text to show. Padded or cut to `length`. */
  text: string;
  length: number;
  align?: "left" | "right";
  /** Delay before the first cell flips, in ms. Cells then ripple left to right. */
  delay?: number;
}

/** A run of split-flap cells. Decorative: put the real text in an aria-label nearby. */
export function SplitFlap({ text, length, align = "left", delay = 0 }: SplitFlapProps) {
  const padded = (align === "right" ? text.padStart(length) : text.padEnd(length)).slice(0, length);
  return (
    <span className="flap-run" aria-hidden="true">
      {Array.from(padded, (ch, i) => (
        <Flap key={i} char={ch} delay={delay + i * 24} />
      ))}
    </span>
  );
}
