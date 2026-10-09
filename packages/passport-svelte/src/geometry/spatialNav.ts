import type { MapNodeHit } from "#render/frame.ts";
import type { NavDirection, Viewport } from "./types";

const NAV_CONE = 1.5;

const NAV_PERP_WEIGHT = 2;

const NAV_SALIENCE_WEIGHT = 40;

const DIRECTIONS = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
} satisfies Record<NavDirection, { x: number; y: number }>;

interface NavPick {
  readonly index: number;
  readonly cost: number;
}

interface HitNavOptions {
  readonly hits: readonly MapNodeHit[];
  readonly salience: Float32Array;
  readonly from: number | null;
  readonly direction: NavDirection;
  readonly viewport: Viewport;
}

export const nextHitInDirection = ({
  hits,
  salience,
  from,
  direction,
  viewport,
}: HitNavOptions) => {
  const unit = DIRECTIONS[direction];
  const origin = hits.find((hit) => hit.index === from) ?? {
    x: viewport.width / 2,
    y: viewport.height / 2,
  };

  const pick = hits.reduce<NavPick | null>((best, at) => {
    const dx = at.x - origin.x;
    const dy = at.y - origin.y;
    const along = dx * unit.x + dy * unit.y;
    const perp = Math.abs(dx * unit.y - dy * unit.x);
    const cost = along + NAV_PERP_WEIGHT * perp - NAV_SALIENCE_WEIGHT * salience[at.index];

    if (at.index === from || along <= 0 || perp > NAV_CONE * along) return best;
    if (at.x < 0 || at.x > viewport.width || at.y < 0 || at.y > viewport.height) return best;

    return best === null || cost < best.cost ? { index: at.index, cost } : best;
  }, null);

  return pick?.index ?? null;
};
