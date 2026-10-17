// i18n-ignore-file: SVG path data

const DOT_CENTER_SHARE = 0.85;
const DOT_RADIUS_SHARE = 0.15;
const DOT_RADIUS_MIN = 4;
const DOT_GAP_SHARE = 0.035;
const DOT_GAP_MIN = 1.5;
const CUTOUT_EDGE = 0.25;

export interface PresenceDotGeometry {
  readonly center: number;
  readonly cutoutRadius: number;
  readonly dotOffset: number;
  readonly dotSize: number;
}

export const presenceDotGeometry = (avatarSize: number): PresenceDotGeometry => {
  const radius = Math.max(DOT_RADIUS_MIN, avatarSize * DOT_RADIUS_SHARE);
  const gap = Math.max(DOT_GAP_MIN, avatarSize * DOT_GAP_SHARE);
  const center = avatarSize * DOT_CENTER_SHARE;

  return {
    center,
    cutoutRadius: radius + CUTOUT_EDGE,
    dotOffset: center - radius + gap,
    dotSize: 2 * (radius - gap),
  };
};

export const avatarMaskPath = (avatarSize: number) => `M0 0H${avatarSize}V${avatarSize}H0Z`;

export const presenceCutoutPath = (avatarSize: number) => {
  const { center, cutoutRadius } = presenceDotGeometry(avatarSize);
  const arc = `a${cutoutRadius} ${cutoutRadius} 0 1 0`;

  return `${avatarMaskPath(avatarSize)}M${center - cutoutRadius} ${center}${arc} ${2 * cutoutRadius} 0${arc} ${-2 * cutoutRadius} 0Z`;
};
