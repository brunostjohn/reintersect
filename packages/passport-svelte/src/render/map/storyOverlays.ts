import type { MapOverlayFrame, MapOverlayKind } from "#render/frame.ts";
import type { PassportScene } from "#types.ts";
import type { LabelSprites, MapPaint, PaintSurfaceFactory } from "./types";
import { createDecisionsOverlay } from "./decisionsOverlay";
import { createPeopleOverlay } from "./peopleOverlay";
import { createTerritoryOverlay } from "./territoryOverlay";

const MIN_OVERLAY_ALPHA = 0.005;

const REDUCED_OVERLAY_MS = 1e9;

type OverlayDraw = (paint: MapPaint, overlay: MapOverlayFrame) => void;

interface StoryOverlaysOptions {
  readonly scene: PassportScene;
  readonly sprites: LabelSprites;
  readonly onReady: () => void;
  readonly createSurface: PaintSurfaceFactory;
}

export const createStoryOverlays = (options: StoryOverlaysOptions) => {
  const people = createPeopleOverlay(options);
  const draws: Readonly<Record<MapOverlayKind, OverlayDraw>> = {
    people: people.draw,
    territory: createTerritoryOverlay(options.scene).draw,
    decisions: createDecisionsOverlay(options.scene).draw,
  };

  const draw = (paint: MapPaint) => {
    for (const overlay of paint.frame.look.overlays) {
      if (overlay.alpha <= MIN_OVERLAY_ALPHA) continue;

      draws[overlay.kind](
        paint,
        paint.reducedMotion ? { ...overlay, elapsedMs: REDUCED_OVERLAY_MS } : overlay,
      );
    }
  };

  return { draw, destroy: people.destroy };
};
