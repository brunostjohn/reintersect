import type { RecapCardDot, RecapCardFace, RecapCardFacehash, RecapCardImages } from "./types";
import { computeFacehash, DEFAULT_COLORS, getColor } from "@reintersect/facehash";
import { Array, Option } from "effect";
import { firstLetter, paletteColor, personInitials } from "$lib/initials";
import { MARK_DOTS } from "$lib/markDots";
import { facehashImage } from "./facehashImage";

export const FACT_SEPARATOR = " · ";

const FACE_TILT = 5;

const MARK_FILL_ORDER = [
  "centre",
  "inner-left",
  "inner-right",
  "middle",
  "top",
  "upper-left",
  "lower-left",
  "bottom",
  "upper-right",
  "lower-right",
];

export interface CardPerson {
  readonly id: string;
  readonly name: string;
}

interface FacehashFaceOptions {
  readonly key: string;
  readonly initials: string;
}

export const facehashFace = ({ key, initials }: FacehashFaceOptions): RecapCardFacehash => {
  const { faceType, colorIndex, rotation } = computeFacehash({ name: key });
  const tilt = { x: rotation.y * FACE_TILT, y: -rotation.x * FACE_TILT };

  return {
    kind: "facehash",
    key,
    src: facehashImage({ face: faceType, color: getColor(DEFAULT_COLORS, colorIndex), tilt }),
    initials,
    tilt,
  };
};

export const cardFace =
  (photos: RecapCardImages["photos"]) =>
  ({ id, name }: CardPerson) =>
    Option.match(Option.fromNullable(photos.get(id)), {
      onSome: (src): RecapCardFace => ({ kind: "photo", key: id, src }),
      onNone: (): RecapCardFace => facehashFace({ key: id, initials: personInitials(name) }),
    });

export const markDots = (faces: readonly RecapCardFace[]) => {
  const faceByDot = new Map(Array.zip(MARK_FILL_ORDER, faces));

  return Array.map(
    MARK_DOTS,
    ({ key, x, y }): RecapCardDot => ({
      key,
      x,
      y,
      face: faceByDot.get(key) ?? null,
      accent: key === MARK_FILL_ORDER[0] && faceByDot.has(key),
    }),
  );
};

interface CardWorkspaceOptions {
  readonly name: string;
  readonly logo: string | null;
}

export const cardWorkspace = ({ name, logo }: CardWorkspaceOptions) => ({
  logo,
  initial: firstLetter(name),
  color: paletteColor(name),
});
