"use client";

import {
  AnimatePresence,
  motion,
  useDragControls,
  useReducedMotion,
  type PanInfo,
} from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type SheetProps = {
  open: boolean;
  onClose: () => void;
  label: string;
  /** Stacking order; nested sheets (paywall, legal) sit above drawers. */
  z?: number;
  maxWidth?: number;
  /** Extra classes for the panel (height, padding, tone). */
  className?: string;
  /** Lets the backdrop stay see-through so the stage reads behind frosted glass. */
  scrim?: "dark" | "light";
  dismissible?: boolean;
  children: React.ReactNode;
};

/**
 * Portaled bottom sheet: spring slide-up, drag-to-dismiss, Escape to close,
 * frosted smoked-glass panel. Portals to <body> so fixed descendants and
 * nested sheets are never trapped inside a transformed ancestor.
 */
export function Sheet({
  open,
  onClose,
  label,
  z = 60,
  maxWidth = 480,
  className = "",
  scrim = "dark",
  dismissible = true,
  children,
}: SheetProps) {
  const reduce = useReducedMotion();
  const controls = useDragControls();
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    panelRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dismissible) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus?.({ preventScroll: true });
    };
  }, [open, onClose, dismissible]);

  if (!mounted) return null;

  function onDragEnd(_: unknown, info: PanInfo) {
    if (dismissible && (info.offset.y > 120 || info.velocity.y > 700)) onClose();
  }

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          key="sheet"
          className="fixed inset-0 flex items-end justify-center"
          style={{ zIndex: z }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0.01 : 0.26 }}
        >
          <div
            className={`absolute inset-0 ${
              scrim === "dark"
                ? "bg-[rgba(4,2,6,0.62)] backdrop-blur-xl"
                : "bg-[rgba(4,2,6,0.38)] backdrop-blur-[2px]"
            }`}
            onClick={dismissible ? onClose : undefined}
            aria-hidden
          />
          <motion.div
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            className={`hush-sheet relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] outline-none ${className}`}
            style={{ maxWidth }}
            initial={reduce ? { opacity: 0 } : { y: "104%" }}
            animate={reduce ? { opacity: 1 } : { y: 0 }}
            exit={reduce ? { opacity: 0 } : { y: "104%" }}
            transition={
              reduce
                ? { duration: 0.01 }
                : { type: "spring", damping: 34, stiffness: 340, mass: 0.9 }
            }
            drag={reduce || !dismissible ? false : "y"}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.4 }}
            dragListener={false}
            dragControls={controls}
            onDragEnd={onDragEnd}
          >
            <div
              className="flex shrink-0 cursor-grab justify-center pb-1.5 pt-3 active:cursor-grabbing"
              style={{ touchAction: "none" }}
              onPointerDown={(e) => dismissible && controls.start(e)}
              aria-hidden
            >
              <span className="h-1 w-10 rounded-full bg-[rgba(232,184,125,0.3)]" />
            </div>
            {children}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
