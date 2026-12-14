"use client";

import { motion } from "framer-motion";

export type DockTarget = "story" | "phone" | "fantasy" | "credits";

type Props = {
  active: DockTarget;
  onSelect: (target: DockTarget) => void;
};

const icon = {
  width: 20,
  height: 20,
  viewBox: "0 0 20 20",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

const ITEMS: Array<{ id: DockTarget; label: string; glyph: React.ReactNode }> = [
  {
    id: "story",
    label: "Story",
    glyph: (
      <svg {...icon}>
        <rect x="5.2" y="2.6" width="9.6" height="14.8" rx="1.6" />
        <circle cx="12.1" cy="10.2" r=".7" fill="currentColor" />
        <path d="M5.2 17.4 3 16.2V4.2l2.2-1.6" />
      </svg>
    ),
  },
  {
    id: "phone",
    label: "Phone",
    glyph: (
      <svg {...icon}>
        <rect x="5.4" y="2.4" width="9.2" height="15.2" rx="2.2" />
        <path d="M8.6 14.9h2.8" />
      </svg>
    ),
  },
  {
    id: "fantasy",
    label: "Fantasy",
    glyph: (
      <svg {...icon}>
        <path d="M10 2.4l1.5 4.1 4.1 1.5-4.1 1.5L10 13.6 8.5 9.5 4.4 8l4.1-1.5L10 2.4z" />
        <path d="M15.4 12.8l.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7.7-1.9z" />
      </svg>
    ),
  },
  {
    id: "credits",
    label: "Credits",
    glyph: (
      <svg {...icon}>
        <circle cx="10" cy="10" r="7.2" />
        <path d="M12.4 7.4c-.4-.9-1.3-1.3-2.4-1.3-1.4 0-2.4.8-2.4 1.9 0 2.5 5 1.2 5 3.8 0 1.1-1 1.9-2.6 1.9-1.2 0-2.2-.5-2.6-1.4M10 4.6v1.5m0 7.8v1.5" />
      </svg>
    ),
  },
];

/** The single floating glass dock: Story · Phone · Fantasy · Credits. */
export function NavDock({ active, onSelect }: Props) {
  return (
    <motion.nav
      aria-label="Room 412"
      data-testid="nav-dock"
      className="hush-dock fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-[55] flex items-center gap-1 rounded-full p-1.5"
      initial={{ opacity: 0, y: 24, x: "-50%" }}
      animate={{ opacity: 1, y: 0, x: "-50%" }}
      transition={{ type: "spring", stiffness: 260, damping: 24, delay: 0.2 }}
    >
      {ITEMS.map((item) => (
        <button
          key={item.id}
          type="button"
          className="hush-dock-item"
          data-active={active === item.id ? "true" : "false"}
          aria-current={active === item.id ? "true" : undefined}
          onClick={() => onSelect(item.id)}
        >
          <span className="relative">
            {item.glyph}
            {item.id === "phone" ? (
              <span
                className="hush-live-dot absolute -right-1.5 -top-1"
                data-testid="phone-live-dot"
                aria-label="Elena is online"
                role="img"
              />
            ) : null}
          </span>
          {item.label}
        </button>
      ))}
    </motion.nav>
  );
}
