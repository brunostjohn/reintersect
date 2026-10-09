export interface ContourLevel {
  readonly level: number;
  readonly k: number;
  readonly segments: Float32Array;
}

export type TerrainBand = 1 | 2;

export interface TerrainPeak {
  readonly x: number;
  readonly y: number;
  readonly value: number;
  readonly band: TerrainBand;
  readonly node: number;
  readonly rank: number;
  readonly appearsAtMs: number;
}

export interface Terrain {
  readonly mine: readonly ContourLevel[];
  readonly rest: readonly ContourLevel[];
  readonly growth: readonly (readonly ContourLevel[])[];
  readonly peaks: readonly TerrainPeak[];
}
