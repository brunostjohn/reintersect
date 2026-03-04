export type { FacehashProps } from "./Facehash.svelte";
export {
  Avatar,
  type AvatarContextValue,
  AvatarFallback,
  AvatarImage,
  getAvatarContext,
  type ImageLoadingStatus,
} from "./avatar/index.ts";
export {
  type ComputeFacehashOptions,
  computeFacehash,
  DEFAULT_COLORS,
  FACE_TYPES,
  type FacehashData,
  type FaceType,
  getColor,
  stringHash,
} from "./core/index.ts";
export { default as Facehash, type Intensity3D, type Variant } from "./Facehash.svelte";
export {
  CrossFace,
  CurvedFace,
  FACES,
  type FaceComponent,
  type FaceProps,
  LineFace,
  RoundFace,
} from "./faces/index.ts";
