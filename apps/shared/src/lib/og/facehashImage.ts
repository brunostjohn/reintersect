// i18n-ignore-file: builds SVG markup for the OG renderer, no user-visible copy
import {
  CrossFace,
  CurvedFace,
  type FaceComponent,
  type FaceType,
  LineFace,
  RoundFace,
} from "@reintersect/facehash";
import { Encoding } from "effect";
import { render } from "svelte/server";

const FACES: Record<FaceType, FaceComponent> = {
  round: RoundFace,
  cross: CrossFace,
  line: LineFace,
  curved: CurvedFace,
};

const FACE_BOX = { x: 20, y: 21, width: 60, height: 24 };

const SVG_COMMENTS = /<!--[\s\S]*?-->/gu;

const SVG_TITLES = /<title>[\s\S]*?<\/title>/gu;

export interface FacehashImageOptions {
  readonly face: FaceType;
  readonly color: string;
  readonly tilt: { readonly x: number; readonly y: number };
}

export const facehashImage = ({ face, color, tilt }: FacehashImageOptions) => {
  const { body } = render(FACES[face], {
    props: { ...FACE_BOX, x: FACE_BOX.x + tilt.x, y: FACE_BOX.y + tilt.y },
  });
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100" color="#000000">',
    '<defs><radialGradient id="glow" cx="50%" cy="50%" r="100%">',
    '<stop offset="0%" stop-color="#ffffff" stop-opacity="0.15"/>',
    '<stop offset="60%" stop-color="#ffffff" stop-opacity="0"/>',
    "</radialGradient></defs>",
    `<rect width="100" height="100" fill="${color}"/>`,
    '<rect width="100" height="100" fill="url(#glow)"/>',
    body.replace(SVG_COMMENTS, "").replace(SVG_TITLES, ""),
    "</svg>",
  ].join("");

  return `data:image/svg+xml;base64,${Encoding.encodeBase64(svg)}`;
};
