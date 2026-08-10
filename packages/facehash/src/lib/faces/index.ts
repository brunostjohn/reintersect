import type { Component } from "svelte";
import CrossFace from "./CrossFace.svelte";
import CurvedFace from "./CurvedFace.svelte";
import LineFace from "./LineFace.svelte";
import RoundFace from "./RoundFace.svelte";

export type FaceProps = {
  class?: string;
  style?: string;
  x?: number | string;
  y?: number | string;
  width?: number | string;
  height?: number | string;
  weight?: number;
};

export type FaceComponent = Component<FaceProps>;

export interface FaceViewBox {
  width: number;
  height: number;
}

/**
 * All available face components
 */
export const FACES: readonly FaceComponent[] = [
  RoundFace,
  CrossFace,
  LineFace,
  CurvedFace,
] as const;

/**
 * viewBox dimensions of each face SVG, index-aligned with FACES.
 */
export const FACE_VIEWBOXES: readonly FaceViewBox[] = [
  { width: 63, height: 15 },
  { width: 71, height: 23 },
  { width: 82, height: 8 },
  { width: 63, height: 9 },
] as const;

export { CrossFace, CurvedFace, LineFace, RoundFace };
