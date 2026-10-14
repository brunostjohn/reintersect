export type FaceStackSize = "xs" | "sm";

export const FACE_STACK_OVERFLOW_MAX = 99;

interface FaceStackStyle {
  readonly face: number;
  readonly overlap: number;
  readonly gap: number;
  readonly faceClass: string;
  readonly stepClass: string;
  readonly countClass: string;
  readonly wideCountClass: string;
}

export const FACE_STACK_STYLE: Record<FaceStackSize, FaceStackStyle> = {
  xs: {
    face: 16,
    overlap: 6,
    gap: 1.5,
    faceClass: "size-4",
    stepClass: "-ms-1.5",
    countClass: "text-[9px]",
    wideCountClass: "text-[7px] tracking-tighter",
  },
  sm: {
    face: 20,
    overlap: 8,
    gap: 2,
    faceClass: "size-5",
    stepClass: "-ms-2",
    countClass: "text-[10px]",
    wideCountClass: "text-[8px] tracking-tighter",
  },
};

const SOLID_MASK = "linear-gradient(#000, #000)";

interface FaceMaskOptions {
  readonly size: FaceStackSize;
  readonly covered: boolean;
}

const hole = (x: number, y: number, radius: number) =>
  `radial-gradient(circle at ${x}px ${y}px, transparent ${radius}px, #000 ${radius + 0.5}px)`;

const coveredMask = (size: FaceStackSize) => {
  const { face, overlap, gap } = FACE_STACK_STYLE[size];

  return hole(face * 1.5 - overlap, face / 2, face / 2 + gap);
};

const COVERED_MASK: Record<FaceStackSize, string> = {
  xs: coveredMask("xs"),
  sm: coveredMask("sm"),
};

export const faceMask = ({ size, covered }: FaceMaskOptions) =>
  covered ? COVERED_MASK[size] : SOLID_MASK;
