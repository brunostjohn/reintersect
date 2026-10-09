import type { Viewport } from "#geometry/types.ts";
import type { MapFrame } from "#render/frame.ts";
import type { MapTheme } from "#render/theme.ts";
import type { PassportScene, PassportTheme } from "#types.ts";

export type CubicBezier = readonly [number, number, number, number];

export interface PaintSurface {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
}

export type PaintSurfaceFactory = (width: number, height: number) => PaintSurface | null;

export interface MapPaintEnv {
  readonly theme: PassportTheme;
  readonly viewport: Viewport;
  readonly dpr: number;
  readonly backingDpr: number;
  readonly reducedMotion: boolean;
}

export interface MapPaint {
  readonly ctx: CanvasRenderingContext2D;
  readonly scene: PassportScene;
  readonly theme: MapTheme;
  readonly dark: boolean;
  readonly frame: MapFrame;
  readonly viewport: Viewport;
  readonly dpr: number;
  readonly backingDpr: number;
  readonly scale: number;
  readonly faceR: number;
  readonly reducedMotion: boolean;
  readonly cx: number;
  readonly cy: number;
  readonly sx: (x: number) => number;
  readonly sy: (y: number) => number;
  readonly textWidth: (text: string, font: string) => number;
  readonly createSurface: PaintSurfaceFactory;
}

export interface LodFrame {
  readonly radius: Float32Array;
  readonly show: Float32Array;
  readonly weight: Float32Array;
  readonly linkShow: Float32Array;
  readonly linkWeight: Float32Array;
}

export interface MapVisibleNode {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

export interface LabelAnchor {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly text?: string;
  readonly weight?: number;
}

export interface LabelBox {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export interface LabelGuard {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
}

export interface LabelCandidate {
  readonly key: string;
  readonly anchor: string;
  readonly text: string;
  readonly font: string;
  readonly color: string;
  readonly h: number;
  readonly rank: number;
  readonly dot?: string;
  readonly cell?: boolean;
}

export interface LabelSelection {
  readonly candidates: readonly LabelCandidate[];
  readonly blockers: readonly LabelBox[];
  readonly guard: LabelGuard | null;
}

export type LabelDim = (anchorKey: string) => number;

export interface LabelStore {
  readonly clear: () => void;
  readonly beginFrame: () => void;
  readonly anchor: (key: string, anchor: LabelAnchor) => void;
  readonly select: (paint: MapPaint, selection: LabelSelection) => void;
  readonly update: (paint: MapPaint) => boolean;
  readonly draw: (paint: MapPaint, dim: LabelDim) => void;
}

export interface LabelSpriteSpec {
  readonly text: string;
  readonly font: string;
  readonly color: string;
  readonly h: number;
}

export interface LabelSprite {
  readonly image: CanvasImageSource;
  readonly width: number;
  readonly height: number;
  readonly pad: number;
}

export interface LabelSprites {
  readonly get: (paint: MapPaint, spec: LabelSpriteSpec) => LabelSprite | null;
  readonly clear: () => void;
}

export interface TerrainPathLevel {
  readonly k: number;
  readonly path: Path2D;
}

export interface TerrainPaths {
  readonly mine: readonly TerrainPathLevel[];
  readonly rest: readonly TerrainPathLevel[];
  readonly growth: readonly (readonly TerrainPathLevel[])[];
}

export interface RingDepthDraw {
  readonly softAlpha: number;
  readonly sharpAlpha: number;
  readonly blurPx: number;
}

export interface RingSprites {
  readonly pump: (paint: MapPaint) => boolean;
  readonly draw: (paint: MapPaint, depth: RingDepthDraw) => boolean;
  readonly clear: () => void;
}

export interface FaceSource {
  readonly image: () => CanvasImageSource | null;
  readonly destroy: () => void;
}
