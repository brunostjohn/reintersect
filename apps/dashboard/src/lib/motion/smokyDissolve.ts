import {
  boxBlurHorizontal,
  boxBlurVertical,
  computeLatticeOffsets,
  LATTICE_STEP_PX,
  premultiply,
  remapDisplaced,
  seedNoiseField,
} from "./smokyDissolveKernels";

const SMOKE_DURATION_MS = 550;
const SMOKE_GRAVITY_PX_PER_S2 = 150;
const SMOKE_WARP_PX = 30;
const SMOKE_MAX_BLUR_PX = 12;
const SMOKE_SWAY_PX = 0;
const SMOKE_SPIN_DEG = 3;
const SMOKE_CHURN_PX_PER_S = 30;
const SMOKE_SPREAD_PERCENT = 0;
const SMOKE_WARP_DURATION_MS = 2000;
const SWAY_FREQUENCY = 5;
const CHURN_FREQUENCY = 3.2;
const CHURN_HORIZONTAL_RATIO = 0.3;
const DISSOLVE_ALPHA_EXPONENT = 1.6;
const PAD_MARGIN_PX = 6;
const MAX_PAD_PX = 80;
const MAX_PIXEL_RATIO = 2;
const BLUR_ACTIVATION_PX = 0.3;
const BLUR_RADIUS_FACTOR = 1.22;
const MIN_HALF_RES_BOX_RADIUS = 2;
const WORK_CANVAS_Z_INDEX = 60;
const SMOKE_NOISE_SEED = 4;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

type CubicBezier = readonly [number, number, number, number];

const DEFAULT_EASING: CubicBezier = [0.25, 0.1, 0.25, 1];
const EASING_KEYWORDS = new Map<string, CubicBezier>([
  ["linear", [0, 0, 1, 1]],
  ["ease", DEFAULT_EASING],
  ["ease-in", [0.42, 0, 1, 1]],
  ["ease-out", [0, 0, 0.58, 1]],
  ["ease-in-out", [0.42, 0, 0.58, 1]],
]);
const CUBIC_BEZIER_PATTERN =
  /cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/;
const NEWTON_PASSES = [0, 1, 2, 3, 4, 5];
const NEWTON_EPSILON = 1e-4;
const NEWTON_SLOPE_EPSILON = 1e-6;

const easingControlPoints = (raw: string): CubicBezier => {
  const keyword = EASING_KEYWORDS.get(raw.trim());
  if (keyword !== undefined) return keyword;

  const matched = CUBIC_BEZIER_PATTERN.exec(raw);
  if (matched === null) return DEFAULT_EASING;

  return [Number(matched[1]), Number(matched[2]), Number(matched[3]), Number(matched[4])];
};

export const makeEaseSampler = (raw: string) => {
  const [x1, y1, x2, y2] = easingControlPoints(raw);
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const curveX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  const curveY = (t: number) => ((ay * t + by) * t + cy) * t;
  const solveX = (x: number) =>
    NEWTON_PASSES.reduce((t) => {
      const error = curveX(t) - x;
      const slope = slopeX(t);
      if (Math.abs(error) < NEWTON_EPSILON || Math.abs(slope) < NEWTON_SLOPE_EPSILON) return t;

      return t - error / slope;
    }, x);

  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;

    return curveY(solveX(x));
  };
};

const SMOKE_NOISE = seedNoiseField(SMOKE_NOISE_SEED);
const WARP_EASE = makeEaseSampler("cubic-bezier(0.22, 1, 0.36, 1)");
const BLUR_EASE = makeEaseSampler("ease-in");
const GRAVITY_EASE = makeEaseSampler("ease-in");
const DISSOLVE_EASE = makeEaseSampler("ease-out");

interface SnapshotOptions {
  readonly image: HTMLImageElement;
  readonly widthCss: number;
  readonly heightCss: number;
  readonly radiusPx: number;
  readonly pixelRatio: number;
}

interface Snapshot {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8ClampedArray;
}

const snapshotTile = ({
  image,
  widthCss,
  heightCss,
  radiusPx,
  pixelRatio,
}: SnapshotOptions): Snapshot | undefined => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(widthCss * pixelRatio));
  canvas.height = Math.max(1, Math.round(heightCss * pixelRatio));

  const context = canvas.getContext("2d");
  if (context === null) return undefined;

  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.beginPath();
  context.moveTo(radiusPx, 0);
  context.arcTo(widthCss, 0, widthCss, heightCss, radiusPx);
  context.arcTo(widthCss, heightCss, 0, heightCss, radiusPx);
  context.arcTo(0, heightCss, 0, 0, radiusPx);
  context.arcTo(0, 0, widthCss, 0, radiusPx);
  context.closePath();
  context.clip();

  const cover = Math.max(widthCss / image.naturalWidth, heightCss / image.naturalHeight);
  const drawWidth = image.naturalWidth * cover;
  const drawHeight = image.naturalHeight * cover;
  context.drawImage(
    image,
    (widthCss - drawWidth) / 2,
    (heightCss - drawHeight) / 2,
    drawWidth,
    drawHeight,
  );

  try {
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);

    return { width: canvas.width, height: canvas.height, pixels: premultiply(data) };
  } catch {
    return undefined;
  }
};

export interface DissolveImageTileOptions {
  readonly host: HTMLElement;
  readonly image: HTMLImageElement;
  readonly radiusPx: number;
}

export const dissolveImageTile = ({
  host,
  image,
  radiusPx,
}: DissolveImageTileOptions): Promise<void> => {
  if (globalThis.matchMedia?.(REDUCED_MOTION_QUERY).matches === true) return Promise.resolve();
  if (image.naturalWidth === 0 || image.naturalHeight === 0) return Promise.resolve();

  const rect = host.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return Promise.resolve();

  const pixelRatio = Math.min(globalThis.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  const snapshot = snapshotTile({
    image,
    widthCss: rect.width,
    heightCss: rect.height,
    radiusPx,
    pixelRatio,
  });
  if (snapshot === undefined) return Promise.resolve();

  const padCss = Math.min(
    Math.ceil(SMOKE_WARP_PX / 2 + SMOKE_MAX_BLUR_PX * 2) + PAD_MARGIN_PX,
    MAX_PAD_PX,
  );
  const padDevice = Math.round(padCss * pixelRatio);
  const workWidth = snapshot.width + padDevice * 2;
  const workHeight = snapshot.height + padDevice * 2;
  const halfWidth = Math.ceil(workWidth / 2);
  const halfHeight = Math.ceil(workHeight / 2);

  const canvas = document.createElement("canvas");
  canvas.width = workWidth;
  canvas.height = workHeight;
  canvas.style.cssText = `position:fixed;pointer-events:none;z-index:${WORK_CANVAS_Z_INDEX};left:${rect.left - padCss}px;top:${rect.top - padCss}px;width:${rect.width + padCss * 2}px;height:${rect.height + padCss * 2}px;will-change:transform,opacity;`;

  const halfCanvas = document.createElement("canvas");
  halfCanvas.width = halfWidth;
  halfCanvas.height = halfHeight;

  const context = canvas.getContext("2d");
  const halfContext = halfCanvas.getContext("2d");
  if (context === null || halfContext === null) return Promise.resolve();

  context.imageSmoothingQuality = "high";

  const workData = context.createImageData(workWidth, workHeight);
  const halfData = halfContext.createImageData(halfWidth, halfHeight);
  const blurScratch = new Uint8ClampedArray(halfData.data.length);
  const latticeWidth = Math.ceil(workWidth / LATTICE_STEP_PX) + 2;
  const latticeHeight = Math.ceil(workHeight / LATTICE_STEP_PX) + 2;
  const offsetsX = new Float32Array(latticeWidth * latticeHeight);
  const offsetsY = new Float32Array(latticeWidth * latticeHeight);
  const displacementSource = {
    source: snapshot.pixels,
    sourceWidth: snapshot.width,
    sourceHeight: snapshot.height,
    offsetsX,
    offsetsY,
    latticeWidth,
    padDevice,
  };

  const paint = (blurPx: number) => {
    const boxRadius =
      blurPx > BLUR_ACTIVATION_PX ? Math.round(blurPx * pixelRatio * BLUR_RADIUS_FACTOR) : 0;

    if (boxRadius < MIN_HALF_RES_BOX_RADIUS) {
      remapDisplaced({
        ...displacementSource,
        destination: workData.data,
        destinationWidth: workWidth,
        destinationHeight: workHeight,
        step: 1,
        straight: true,
      });
      context.putImageData(workData, 0, 0);
      return;
    }

    remapDisplaced({
      ...displacementSource,
      destination: halfData.data,
      destinationWidth: halfWidth,
      destinationHeight: halfHeight,
      step: 2,
      straight: false,
    });

    const radius = Math.max(1, Math.round(boxRadius / 2));
    const passSize = { width: halfWidth, height: halfHeight, radius };
    boxBlurHorizontal({ ...passSize, source: halfData.data, destination: blurScratch });
    boxBlurHorizontal({ ...passSize, source: blurScratch, destination: halfData.data });
    boxBlurVertical({
      ...passSize,
      source: halfData.data,
      destination: blurScratch,
      straight: false,
    });
    boxBlurVertical({
      ...passSize,
      source: blurScratch,
      destination: halfData.data,
      straight: true,
    });
    halfContext.putImageData(halfData, 0, 0);
    context.clearRect(0, 0, workWidth, workHeight);
    context.drawImage(halfCanvas, 0, 0, halfWidth, halfHeight, 0, 0, workWidth, workHeight);
  };

  document.body.append(canvas);
  host.style.visibility = "hidden";

  return new Promise<void>((resolve) => {
    const start = performance.now();
    const counter = { frame: 0 };

    const tick = (now: number) => {
      const seconds = (now - start) / 1000;
      const rawProgress = Math.min((now - start) / SMOKE_DURATION_MS, 1);
      const progress = DISSOLVE_EASE(rawProgress);
      const fallSeconds = GRAVITY_EASE(progress) * (SMOKE_DURATION_MS / 1000);
      const fallY = 0.5 * SMOKE_GRAVITY_PX_PER_S2 * fallSeconds * fallSeconds;
      const swayX = Math.sin(seconds * SWAY_FREQUENCY) * SMOKE_SWAY_PX * progress;
      const warpProgress = Math.min((now - start) / SMOKE_WARP_DURATION_MS, 1);

      try {
        if (counter.frame % 2 === 0 || rawProgress >= 1) {
          computeLatticeOffsets({
            noise: SMOKE_NOISE,
            offsetsX,
            offsetsY,
            latticeWidth,
            latticeHeight,
            padDevice,
            pixelRatio,
            displacementPx: SMOKE_WARP_PX * WARP_EASE(warpProgress),
            driftX:
              Math.sin(seconds * CHURN_FREQUENCY) * SMOKE_CHURN_PX_PER_S * CHURN_HORIZONTAL_RATIO,
            driftY: SMOKE_CHURN_PX_PER_S * seconds,
          });
          paint(SMOKE_MAX_BLUR_PX * BLUR_EASE(progress));
        }
      } catch {
        canvas.remove();
        host.style.visibility = "";
        resolve();
        return;
      }

      counter.frame += 1;
      canvas.style.transform = `translate(${swayX.toFixed(1)}px, ${fallY.toFixed(1)}px) rotate(${(SMOKE_SPIN_DEG * progress).toFixed(2)}deg) scale(${(1 + (SMOKE_SPREAD_PERCENT / 100) * progress).toFixed(3)})`;
      canvas.style.opacity = (1 - progress ** DISSOLVE_ALPHA_EXPONENT).toFixed(3);

      if (rawProgress < 1) {
        requestAnimationFrame(tick);
        return;
      }

      canvas.remove();
      resolve();
    };

    requestAnimationFrame(tick);
  });
};
