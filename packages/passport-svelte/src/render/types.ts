import type { Viewport } from "#geometry/types.ts";
import type { PassportCountLine, PassportScene, PassportTheme } from "#types.ts";
import type { MapFrame, MapHits, PassportRenderer } from "./frame";

export interface LoadedImage {
  readonly image: CanvasImageSource;
  readonly width: number;
  readonly height: number;
}

export interface FrameLoop {
  readonly request: () => void;
  readonly destroy: () => void;
}

export interface PassportRendererOptions {
  readonly canvas: HTMLCanvasElement;
  readonly scene: PassportScene;
  readonly countLine: PassportCountLine;
  readonly frame: (nowMs: number, viewport: Viewport, dtMs: number) => MapFrame;
  readonly theme: () => PassportTheme;
  readonly isAnimating: () => boolean;
  readonly reducedMotion: () => boolean;
}

export interface PassportRendererHandle extends PassportRenderer {
  readonly request: () => void;
  readonly viewport: () => Viewport;
  readonly mapHits: () => MapHits;
  readonly prepareMap: () => void;
  readonly prepareMapNow: () => void;
}
