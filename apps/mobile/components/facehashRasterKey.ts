import { stringHash } from "@reintersect/facehash/core";
import { PixelRatio } from "react-native";

const FACE_BUCKETS = 180;

export interface FacehashRasterSpec {
  readonly id: string;
  readonly initials: string;
  readonly size: number;
}

const initialsCode = (initials: string) =>
  initials === ""
    ? "none"
    : [...initials].map((glyph) => glyph.codePointAt(0)?.toString(16) ?? "0").join("_");

export const facehashRasterKey = ({ id, initials, size }: FacehashRasterSpec) =>
  `f${stringHash(id) % FACE_BUCKETS}-${initialsCode(initials)}-${size}-${PixelRatio.get()}`;
