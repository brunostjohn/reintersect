import type { MapLook } from "#render/frame.ts";

export const restingLook = (territoryCount: number): MapLook => ({
  offsetX: 0,
  offsetY: 0,
  ringEmphasis: new Float32Array(territoryCount).fill(1),
  ringLabelAlpha: 1,
  labelAlpha: 1,
  hudAlpha: 1,
  faceNameAlpha: 1,
  overlays: [],
});
