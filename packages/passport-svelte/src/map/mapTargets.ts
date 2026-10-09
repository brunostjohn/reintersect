import type { Point, Viewport } from "#geometry/types.ts";
import type { MapNodeHit, MapTerritoryHit, MapView } from "#render/frame.ts";
import type { PassportScene } from "#types.ts";
import { Array, Number } from "effect";
import { lerp } from "#render/map/curves.ts";

const HIT_SLACK_PX = 6;

const HIT_MIN_PX = 10;

const TERRITORY_REACH = 0.45;

const TERRITORY_ZOOM = 3.4;

const FOCUS_MIN_SPAN = 0.08;

const FOCUS_WIDTH_SHARE = 0.62;

const FOCUS_HEIGHT_SHARE = { narrow: 0.42, wide: 0.62 };

const FOCUS_NARROW_PX = 720;

const FOCUS_NARROW_LIFT = 0.25;

const FOCUS_NODE_PULL = 0.35;

const FOCUS_LONE_ZOOM = 2.8;

const clampFocusZoom = Number.clamp({ minimum: 1.4, maximum: 5.5 });

interface NodePick {
  readonly hit: MapNodeHit;
  readonly distance: number;
}

export const pickTerritory = (territories: readonly MapTerritoryHit[], { x, y }: Point) =>
  territories.find((box) => x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1);

export const pickNode = (nodes: readonly MapNodeHit[], { x, y }: Point) =>
  nodes.reduce<NodePick | null>((best, hit) => {
    const distance = Math.hypot(hit.x - x, hit.y - y);

    if (distance > Math.max(hit.r + HIT_SLACK_PX, HIT_MIN_PX)) return best;

    return best === null || distance < best.distance ? { hit, distance } : best;
  }, null)?.hit ?? null;

export const territoryView = ({ world }: PassportScene, id: number) => {
  const territory = world.territories.find((entry) => entry.id === id);

  if (territory === undefined) return null;

  return {
    x: TERRITORY_REACH * Math.cos(territory.mid),
    y: TERRITORY_REACH * Math.sin(territory.mid),
    z: TERRITORY_ZOOM,
  } satisfies MapView;
};

const focusLinks = ({ adjacency, selfIndex }: PassportScene, index: number) => {
  const { offsets, neighbours } = adjacency;
  const links = new Set(neighbours.subarray(offsets[index], offsets[index + 1]));

  links.delete(index);
  links.delete(selfIndex);

  return Array.fromIterable(links);
};

interface FocusViewOptions {
  readonly scene: PassportScene;
  readonly index: number;
  readonly viewport: Viewport;
  readonly fit: number;
  readonly zoom: number;
}

export const focusView = ({ scene, index, viewport, fit, zoom }: FocusViewOptions) => {
  const { x, y } = scene.world;
  const links = focusLinks(scene, index);
  const box = links.reduce(
    (bounds, node) => ({
      x0: Math.min(bounds.x0, x[node]),
      x1: Math.max(bounds.x1, x[node]),
      y0: Math.min(bounds.y0, y[node]),
      y1: Math.max(bounds.y1, y[node]),
    }),
    { x0: x[index], x1: x[index], y0: y[index], y1: y[index] },
  );
  const spanX = Math.max(FOCUS_MIN_SPAN, box.x1 - box.x0);
  const spanY = Math.max(FOCUS_MIN_SPAN, box.y1 - box.y0);
  const narrow = viewport.width < FOCUS_NARROW_PX;
  const usableH = viewport.height * FOCUS_HEIGHT_SHARE[narrow ? "narrow" : "wide"];
  const fitZoom = clampFocusZoom(
    Math.min((FOCUS_WIDTH_SHARE * viewport.width) / (spanX * fit), usableH / (spanY * fit)),
  );
  const z = links.length > 0 ? fitZoom : Math.max(zoom, FOCUS_LONE_ZOOM);
  const lift = narrow ? (viewport.height * FOCUS_NARROW_LIFT) / (fit * z) : 0;

  return {
    x: lerp({ from: (box.x0 + box.x1) / 2, to: x[index], t: FOCUS_NODE_PULL }),
    y: lerp({ from: (box.y0 + box.y1) / 2, to: y[index], t: FOCUS_NODE_PULL }) + lift,
    z,
  } satisfies MapView;
};
