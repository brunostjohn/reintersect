interface CameraLayoutOptions {
  width: number;
  height: number;
  compact: boolean;
  content: number;
  dialog: number;
}

interface CameraTargetBoxesOptions {
  camera: Pick<DOMRect, "left" | "top">;
  target: Pick<DOMRect, "left" | "top" | "width" | "height">;
  chrome?: Pick<DOMRect, "left" | "top" | "width" | "height">;
  scale: number;
}

export const cameraTargetBoxes = ({ camera, target, chrome, scale }: CameraTargetBoxesOptions) => {
  const toCanvas = (rect: CameraTargetBoxesOptions["target"]) => ({
    x: (rect.left - camera.left) / scale,
    y: (rect.top - camera.top) / scale,
    width: rect.width / scale,
    height: rect.height / scale,
  });
  const box = toCanvas(target);
  if (!chrome) return { box, framingBox: box };

  const fixed = toCanvas(chrome);
  const x = Math.min(box.x, fixed.x);
  const y = Math.min(box.y, fixed.y);

  return {
    box,
    framingBox: {
      x,
      y,
      width: Math.max(box.x + box.width, fixed.x + fixed.width) - x,
      height: Math.max(box.y + box.height, fixed.y + fixed.height) - y,
    },
  };
};

export const cameraLayout = ({ width, height, compact, content, dialog }: CameraLayoutOptions) => {
  if (compact) return { width, height, x: 0, y: 0, scale: 1 };

  const canvasWidth = width >= 1056 ? 1280 : 1056;
  const baseScale = width / canvasWidth;
  const contentZoom = width >= 1056 ? 0 : canvasWidth / (canvasWidth - 288) - 1;
  const maximumZoom = width >= 1056 ? 1 : Math.max(1.22, 1 + contentZoom);
  const canvasHeight = height / Math.max(0.01, baseScale * maximumZoom);
  const scale = baseScale * (1 + content * contentZoom + dialog * 0.22);
  const center = canvasWidth / 2 + content * 144;

  return {
    width: canvasWidth,
    height: canvasHeight,
    x: Math.max(width - canvasWidth * scale, Math.min(0, width / 2 - center * scale)),
    y: (height - canvasHeight * scale) / 2,
    scale,
  };
};

interface FocusedCameraOptions {
  camera: ReturnType<typeof cameraLayout>;
  target: { x: number; y: number; width: number; height: number };
  width: number;
  height: number;
  compact: boolean;
  zoom: number;
}

export const focusedCamera = ({ camera, target, width, height, zoom }: FocusedCameraOptions) => {
  const scale = Math.min(
    camera.scale * zoom,
    (width - 24) / Math.max(1, target.width),
    (height - 24) / Math.max(1, target.height),
  );
  const x = width / 2 - (target.x + target.width / 2) * scale;
  const y = height / 2 - (target.y + target.height / 2) * scale;
  const bound = (position: number, viewport: number, document: number) =>
    document < viewport
      ? (viewport - document) / 2
      : Math.max(viewport - document, Math.min(0, position));

  return {
    ...camera,
    x: bound(x, width, camera.width * scale),
    y: bound(y, height, camera.height * scale),
    scale,
  };
};

interface CameraInterpolationOptions {
  from: ReturnType<typeof cameraLayout>;
  to: ReturnType<typeof cameraLayout>;
  progress: number;
}

export const interpolateCamera = ({ from, to, progress }: CameraInterpolationOptions) => ({
  ...to,
  x: from.x + (to.x - from.x) * progress,
  y: from.y + (to.y - from.y) * progress,
  scale: from.scale + (to.scale - from.scale) * progress,
});

const TARGET_ZOOM: Readonly<Record<string, { desktop: number; compact: number }>> = {
  "github-credit": { desktop: 1.8, compact: 1.35 },
  "pull-request": { desktop: 1.25, compact: 1.1 },
};
const FRAMED_ZOOM = { desktop: 1.1, compact: 1.04 };

export const framedZoom = (target: string | null, compact: boolean) => {
  const zoom = (target === null ? undefined : TARGET_ZOOM[target]) ?? FRAMED_ZOOM;

  return compact ? zoom.compact : zoom.desktop;
};

export const framesWithoutChrome = (target: string | null) => target === "github-credit";

export const framesTarget = (target: string | null) =>
  target === "source-quote" ||
  target === "updated-clause" ||
  target === "github-credit" ||
  target === "pull-request" ||
  target === "citation-popover";
