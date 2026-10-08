import {
  computeFacehash,
  DEFAULT_COLORS,
  FACE_SVG_DATA,
  getColor,
} from "@reintersect/facehash/core";
import { Resvg } from "@resvg/resvg-js";

export const FACEHASH_SIZE = 256;

const FACE_COLOR = "#000000";
const FACE_WIDTH_RATIO = 0.6;
const INITIALS_FONT_RATIO = 0.26;
const INITIALS_MARGIN_RATIO = 0.08;
const INITIALS_BASELINE_RATIO = 0.8;
const INITIALS_FONT_STACK = "Menlo, Consolas, 'DejaVu Sans Mono', monospace";

const MAX_INITIALS_LENGTH = 2;

export const sanitizeInitials = (raw: string | undefined): string =>
  (raw ?? "")
    .replace(/[^A-Za-z0-9]/g, "")
    .slice(0, MAX_INITIALS_LENGTH)
    .toUpperCase();

export interface FacehashOptions {
  readonly id: string;
  readonly initials?: string | undefined;
}

const parseViewBox = (viewBox: string): { width: number; height: number } => {
  const [, , width = 0, height = 0] = viewBox.split(" ").map(Number);
  return { height, width };
};

export const buildFacehashSvg = ({ id, initials }: FacehashOptions): string => {
  const size = FACEHASH_SIZE;
  const { colorIndex, faceType } = computeFacehash({ name: id });
  const backgroundColor = getColor(DEFAULT_COLORS, colorIndex);
  const face = FACE_SVG_DATA[faceType];
  const cleanInitials = sanitizeInitials(initials);

  const { width: viewBoxWidth, height: viewBoxHeight } = parseViewBox(face.viewBox);
  const faceWidth = size * FACE_WIDTH_RATIO;
  const scale = faceWidth / viewBoxWidth;
  const faceHeight = viewBoxHeight * scale;
  const fontSize = size * INITIALS_FONT_RATIO;
  const initialsMargin = size * INITIALS_MARGIN_RATIO;

  const blockHeight = cleanInitials ? faceHeight + initialsMargin + fontSize : faceHeight;
  const blockTop = (size - blockHeight) / 2;
  const faceX = (size - faceWidth) / 2;

  const facePaths = face.paths.map((d) => `<path d="${d}" fill="${FACE_COLOR}"/>`).join("");
  const initialsBaseline =
    blockTop + faceHeight + initialsMargin + fontSize * INITIALS_BASELINE_RATIO;
  const initialsText = cleanInitials
    ? `<text x="${size / 2}" y="${initialsBaseline}" text-anchor="middle" font-family="${INITIALS_FONT_STACK}" font-size="${fontSize}" font-weight="bold" fill="${FACE_COLOR}">${cleanInitials}</text>`
    : "";

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<rect width="${size}" height="${size}" fill="${backgroundColor}"/>` +
    `<defs><radialGradient id="overlay" cx="50%" cy="50%" r="100%">` +
    `<stop offset="0%" stop-color="#ffffff" stop-opacity="0.15"/>` +
    `<stop offset="60%" stop-color="#ffffff" stop-opacity="0"/>` +
    "</radialGradient></defs>" +
    `<rect width="${size}" height="${size}" fill="url(#overlay)"/>` +
    `<g transform="translate(${faceX} ${blockTop}) scale(${scale})">${facePaths}</g>` +
    `${initialsText}</svg>`
  );
};

export const renderFacehashPng = (options: FacehashOptions): Uint8Array => {
  const resvg = new Resvg(buildFacehashSvg(options), {
    font: { defaultFontFamily: "monospace", loadSystemFonts: true },
  });
  return resvg.render().asPng();
};
