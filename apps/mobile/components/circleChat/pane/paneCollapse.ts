export const PANE_OFFSET_UNRESOLVED = Number.NaN;

export interface PaneOffsetSources {
  readonly native: number;
  readonly reported: number;
}

export const paneScrollOffset = ({ native, reported }: PaneOffsetSources) => {
  "worklet";
  return Number.isNaN(native) ? reported : native;
};

export interface PaneCoverLine {
  readonly startSlot: number;
  readonly blockBottom: number;
  readonly edgeDepth: number;
}

export const paneCoveredAt = ({ startSlot, blockBottom, edgeDepth }: PaneCoverLine) => {
  "worklet";
  return Math.max(0, startSlot + blockBottom - edgeDepth);
};

export interface PaneCoverInput {
  readonly listed: boolean;
  readonly headless: boolean;
  readonly offset: number;
  readonly coveredAt: number;
}

export const paneHeaderCovered = ({ listed, headless, offset, coveredAt }: PaneCoverInput) => {
  "worklet";
  if (!listed) return false;

  return headless || offset > coveredAt;
};
