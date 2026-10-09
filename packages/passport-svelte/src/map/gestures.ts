import type { NavDirection, Point } from "#geometry/types.ts";
import type { GestureInput, KeyInput, KeyIntent } from "./types";

const KEY_PAN_PX = 80;

const KEY_PAN_FAST = 4;

const KEY_ZOOM = 1.5;

const ARROWS: Partial<Record<string, NavDirection>> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

export const NAV_UNITS = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
} satisfies Record<NavDirection, Point>;

const KEYS: Partial<Record<string, KeyIntent>> = {
  "+": { kind: "zoom", factor: KEY_ZOOM },
  "=": { kind: "zoom", factor: KEY_ZOOM },
  "-": { kind: "zoom", factor: 1 / KEY_ZOOM },
  _: { kind: "zoom", factor: 1 / KEY_ZOOM },
  "0": { kind: "fit" },
  Home: { kind: "home" },
  Enter: { kind: "centre" },
  Escape: { kind: "escape" },
};

export const keyIntent = ({ key, shiftKey, altKey, ctrlKey, metaKey }: KeyInput) => {
  if (ctrlKey || metaKey) return null;

  const direction = ARROWS[key];

  if (direction === undefined) return KEYS[key] ?? null;
  if (!shiftKey) return { kind: "move", direction } satisfies KeyIntent;

  const step = KEY_PAN_PX * (altKey ? KEY_PAN_FAST : 1);
  const unit = NAV_UNITS[direction];

  return { kind: "pan", delta: { x: -unit.x * step, y: -unit.y * step } } satisfies KeyIntent;
};

export const isGestureEvent = (event: Event): event is Event & GestureInput =>
  "scale" in event && "clientX" in event && "clientY" in event;
