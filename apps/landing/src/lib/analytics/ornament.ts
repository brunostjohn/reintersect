import type { OrnamentEngagement, OrnamentGesture, OrnamentSurface } from "./types";
import { capture } from "./index";

export const createOrnamentCapture = (surface: OrnamentSurface) => {
  const captured = new Set<OrnamentGesture>();

  return ({ gesture, pointer }: OrnamentEngagement) => {
    if (captured.has(gesture)) return;

    captured.add(gesture);
    capture("landing_ornament_touched", { surface, gesture, pointer_type: pointer });
  };
};
