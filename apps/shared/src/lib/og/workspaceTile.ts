// i18n-ignore-file: builds markup for the email workspace tile renderer, no user-visible copy
import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash";

const TILE_RADIUS_RATIO = 0.25;

const INITIALS_SIZE_RATIO = 7 / 16;

const escapeText = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export interface WorkspaceTileOptions {
  readonly seed: string;
  readonly initials: string;
  readonly size: number;
}

export const workspaceTileHtml = ({ seed, initials, size }: WorkspaceTileOptions) => {
  const color = getColor(DEFAULT_COLORS, stringHash(seed) % DEFAULT_COLORS.length);

  return [
    `<div style="display: flex; width: ${size}px; height: ${size}px; align-items: center; justify-content: center;`,
    ` border-radius: ${size * TILE_RADIUS_RATIO}px; background-color: ${color};`,
    ` font-size: ${Math.round(size * INITIALS_SIZE_RATIO)}px; font-weight: 600; line-height: 1; color: #ffffff;">`,
    escapeText(initials),
    "</div>",
  ].join("");
};
