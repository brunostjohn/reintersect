export interface MapView {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface MapFocusFrame {
  readonly shown: number | null;
  readonly amount: number;
  readonly keep: Uint8Array | null;
  readonly sinceMs: number;
}

export type MapOverlayKind = "people" | "territory" | "decisions";

export interface MapOverlayFrame {
  readonly kind: MapOverlayKind;
  readonly alpha: number;
  readonly elapsedMs: number;
}

export interface MapLook {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly ringEmphasis: Float32Array;
  readonly ringLabelAlpha: number;
  readonly labelAlpha: number;
  readonly hudAlpha: number;
  readonly faceNameAlpha: number;
  readonly overlays: readonly MapOverlayFrame[];
}

export interface MapFrame {
  readonly view: MapView;
  readonly fit: number;
  readonly nowMs: number;
  readonly dtMs: number;
  readonly introMs: number;
  readonly zoomVelocity: number;
  readonly moved: boolean;
  readonly focus: MapFocusFrame;
  readonly look: MapLook;
}

export interface MapNodeHit {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

export interface MapTerritoryHit {
  readonly territory: number;
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export interface MapHits {
  readonly nodes: readonly MapNodeHit[];
  readonly territories: readonly MapTerritoryHit[];
}

export interface RendererStats {
  readonly frameMs: number;
  readonly dpr: number;
}

export interface PassportRenderer {
  readonly draw: (frame: MapFrame) => void;
  readonly stats: () => RendererStats;
  readonly destroy: () => void;
}
