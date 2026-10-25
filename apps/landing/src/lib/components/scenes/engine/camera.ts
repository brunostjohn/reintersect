import type { CameraAlign } from "$lib/components/scenes/types";
import type { CameraBox, CameraView, CameraViewport } from "./types";

export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 820;
export const COMPACT_FRAME_WIDTH = 600;
export const CAMERA_MARGIN = { desktop: 24, compact: 16 } as const;

interface CanvasBoxOptions {
  camera: Pick<DOMRect, "left" | "top" | "width">;
  target: Pick<DOMRect, "left" | "top" | "width" | "height">;
  layoutWidth: number;
}

interface AxisOptions {
  anchor: number;
  start: number;
  size: number;
  scale: number;
  viewport: number;
  extent: number;
  margin: number;
}

interface ClampAxisOptions {
  offset: number;
  scale: number;
  viewport: number;
  extent: number;
}

interface AlignedXOptions {
  from: CameraView;
  box: CameraBox;
  viewport: CameraViewport;
  scale: number;
  align?: CameraAlign;
  margin?: number;
}

interface FramedCameraOptions {
  from: CameraView;
  box: CameraBox;
  viewport: CameraViewport;
  zoom: number;
  align?: CameraAlign;
  margin?: number;
}

interface InterpolateCameraOptions {
  from: CameraView;
  to: CameraView;
  progress: number;
}

interface ProjectOptions {
  view: CameraView;
  box: CameraBox;
  width: number;
}

export const canvasBox = ({ camera, target, layoutWidth }: CanvasBoxOptions): CameraBox => {
  const scale = layoutWidth > 0 ? camera.width / layoutWidth : 1;
  const safeScale = scale > 0 ? scale : 1;

  return {
    x: (target.left - camera.left) / safeScale,
    y: (target.top - camera.top) / safeScale,
    width: target.width / safeScale,
    height: target.height / safeScale,
  };
};

export const fitScale = ({ width, compact, canvasWidth }: CameraViewport) =>
  compact || canvasWidth <= 0 ? 1 : width / canvasWidth;

export const overviewCamera = (viewport: CameraViewport): CameraView => {
  if (viewport.compact) return { x: 0, y: 0, scale: 1 };

  const scale = fitScale(viewport);
  return { x: 0, y: (viewport.height - viewport.canvasHeight * scale) / 2, scale };
};

const clampAxis = ({ offset, scale, viewport, extent }: ClampAxisOptions) => {
  const content = extent * scale;
  if (content <= viewport) return (viewport - content) / 2;

  return Math.max(viewport - content, Math.min(0, offset));
};

const placeAxis = ({ anchor, start, size, scale, viewport, extent, margin }: AxisOptions) => {
  const lowest = margin - start * scale;
  const highest = viewport - margin - (start + size) * scale;
  const revealed = lowest <= highest ? Math.max(lowest, Math.min(highest, anchor)) : lowest;

  return clampAxis({ offset: revealed, scale, viewport, extent });
};

export const framedScale = ({
  viewport,
  box,
  zoom,
  align = "center",
}: Omit<FramedCameraOptions, "from" | "margin">) => {
  const fit = fitScale(viewport);
  if (viewport.compact) return fit;
  if (align === "start") return fit * Math.max(1, zoom);

  const margin = CAMERA_MARGIN.desktop * 2;
  const capped = Math.min(
    fit * Math.max(1, zoom),
    (viewport.width - margin) / Math.max(1, box.width),
    (viewport.height - margin) / Math.max(1, box.height),
  );
  return Math.max(fit, capped);
};

const alignedX = ({
  from,
  box,
  viewport,
  scale,
  align = "center",
  margin = CAMERA_MARGIN.desktop,
}: AlignedXOptions) => {
  if (align === "start") {
    return clampAxis({
      offset: margin - box.x * scale,
      scale,
      viewport: viewport.width,
      extent: viewport.canvasWidth,
    });
  }

  return placeAxis({
    anchor: from.x + (box.x + box.width / 2) * (from.scale - scale),
    start: box.x,
    size: box.width,
    scale,
    viewport: viewport.width,
    extent: viewport.canvasWidth,
    margin: CAMERA_MARGIN.desktop,
  });
};

export const framedCamera = ({
  from,
  box,
  viewport,
  zoom,
  align,
  margin,
}: FramedCameraOptions): CameraView => {
  const scale = framedScale({ viewport, box, zoom, align });
  const edge = viewport.compact ? CAMERA_MARGIN.compact : CAMERA_MARGIN.desktop;
  const centerY = box.y + box.height / 2;
  const y = placeAxis({
    anchor: from.y + centerY * (from.scale - scale),
    start: box.y,
    size: box.height,
    scale,
    viewport: viewport.height,
    extent: viewport.canvasHeight,
    margin: edge,
  });

  if (viewport.compact) return { x: 0, y, scale };

  return { x: alignedX({ from, box, viewport, scale, align, margin }), y, scale };
};

export const interpolateCamera = ({ from, to, progress }: InterpolateCameraOptions) => ({
  x: from.x + (to.x - from.x) * progress,
  y: from.y + (to.y - from.y) * progress,
  scale: from.scale + (to.scale - from.scale) * progress,
});

export const projectCenterX = ({ view, box, width }: ProjectOptions) => {
  if (width <= 0) return null;

  const x = (view.x + (box.x + box.width / 2) * view.scale) / width;
  return x >= 0 && x <= 1 ? x : null;
};
