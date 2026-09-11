export interface WordmarkGlyph {
  id: string;
  order: number;
  d: string;
}

export interface WordmarkViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WordmarkPoint {
  x: number;
  y: number;
}

export interface WordmarkController {
  setSuspended: (suspended: boolean) => void;
  destroy: () => void;
}
