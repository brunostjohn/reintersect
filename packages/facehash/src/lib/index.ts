export type { FacehashProps } from "./Facehash.svelte";
export {
  Avatar,
  type AvatarContextValue,
  AvatarFallback,
  AvatarImage,
  getAvatarContext,
  type ImageLoadingStatus,
} from "./avatar";
export {
  type ComputeFacehashOptions,
  computeFacehash,
  DEFAULT_COLORS,
  FACE_TYPES,
  type FacehashData,
  type FaceType,
  getColor,
  stringHash,
} from "./core";
export { default as Facehash, type Intensity3D, type Variant } from "./Facehash.svelte";
export {
  CrossFace,
  CurvedFace,
  FACES,
  type FaceComponent,
  type FaceProps,
  LineFace,
  RoundFace,
} from "./faces";
