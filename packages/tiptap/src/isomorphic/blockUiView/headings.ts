export type HeadingBase = 2 | 3 | 4;

export interface HeadingLevels {
  readonly header: number;
  readonly section: number;
  readonly prose: (level: 1 | 2 | 3) => number;
}

const HEADING_LEVEL_MAX = 6;

export const BLOCK_UI_HEADING_BASE = 3;

export const headingLevels = (base: HeadingBase = BLOCK_UI_HEADING_BASE): HeadingLevels => ({
  header: base,
  section: base + 1,
  prose: (level) => Math.min(HEADING_LEVEL_MAX, base + 1 + level),
});
