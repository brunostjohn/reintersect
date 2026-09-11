import type { DitherImagePoint } from "./types";

interface FramePointOptions {
  client: DitherImagePoint;
  box: DOMRectReadOnly;
}

export const toFramePoint = ({ client, box }: FramePointOptions): DitherImagePoint => ({
  x: client.x - box.left,
  y: client.y - box.top,
});

interface LensReachOptions {
  point: DitherImagePoint;
  width: number;
  height: number;
  lens: number;
}

export const withinLensReach = ({ point, width, height, lens }: LensReachOptions) => {
  const reach = lens * Math.max(width, height);

  return (
    point.x > -reach && point.x < width + reach && point.y > -reach && point.y < height + reach
  );
};
