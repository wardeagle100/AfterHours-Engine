"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type DoorRevealProps = {
  show: boolean;
  onDone?: () => void;
};

/**
 * Cinematic door-light reveal: a crack of warm light widens as the two door
 * leaves swing apart and the room floods with champagne-rose light.
 */
export function DoorReveal({ show, onDone }: DoorRevealProps) {
  const reduce = useReducedMotion();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!show) return;
    const id = window.setTimeout(() => onDone?.(), reduce ? 400 : 2100);
    return () => window.clearTimeout(id);
  }, [show, onDone, reduce]);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {show ? (
        <motion.div
          key="door-reveal"
          className="door-reveal"
          data-testid="door-reveal"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.6 } }}
          aria-hidden
        >
          <motion.div
            className="door-reveal__light"
            initial={{ opacity: 0, scale: 0.35 }}
            animate={
              reduce
                ? { opacity: 0.6, scale: 1 }
                : { opacity: [0, 0.35, 1, 0.85, 0], scale: [0.35, 0.6, 1.4, 1.7, 1.9] }
            }
            transition={{ duration: reduce ? 0.3 : 2, times: [0, 0.2, 0.5, 0.75, 1], ease: "easeOut" }}
          />
          {reduce ? null : (
            <>
              <motion.div
                className="absolute inset-y-0 left-0 w-1/2 border-r border-[rgba(255,226,184,0.6)] bg-[linear-gradient(90deg,#060408,#12060d)]"
                initial={{ x: 0 }}
                animate={{ x: "-104%" }}
                transition={{ delay: 0.45, duration: 1.15, ease: [0.65, 0, 0.2, 1] }}
              />
              <motion.div
                className="absolute inset-y-0 right-0 w-1/2 border-l border-[rgba(255,226,184,0.6)] bg-[linear-gradient(270deg,#060408,#12060d)]"
                initial={{ x: 0 }}
                animate={{ x: "104%" }}
                transition={{ delay: 0.45, duration: 1.15, ease: [0.65, 0, 0.2, 1] }}
              />
              <motion.div
                className="absolute inset-y-0 left-1/2 w-[3px] -translate-x-1/2 bg-[#fff0d6] shadow-[0_0_60px_18px_rgba(255,214,160,0.85)]"
                initial={{ opacity: 0, scaleY: 0.2 }}
                animate={{ opacity: [0, 1, 1, 0], scaleY: [0.2, 1, 1, 1], width: [3, 3, 18, 60] }}
                transition={{ duration: 1.2, times: [0, 0.2, 0.7, 1] }}
              />
            </>
          )}
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
