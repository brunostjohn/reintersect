interface PanePositionOptions {
  top: number;
  height: number;
  current: number;
  viewport: number;
  maximum: number;
  padding: number;
  centre?: boolean;
}

export const visiblePanePosition = ({
  top,
  height,
  current,
  viewport,
  maximum,
  padding,
  centre = false,
}: PanePositionOptions) => {
  if (centre) return Math.max(0, Math.min(maximum, top + height / 2 - viewport / 2));

  const inset = Math.min(padding, viewport * 0.2);
  const above = top < current + inset;
  const below = top + height > current + viewport - inset;
  if (!(above || below)) return current;

  const desired =
    above || height > viewport - inset * 2 ? top - inset : top + height - viewport + inset;

  return Math.max(0, Math.min(maximum, desired));
};
