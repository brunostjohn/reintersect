import type { RecapFaceLookup, RecapFaceSeed, RecapPerson } from "./types";
import { DEFAULT_COLORS, FACES, stringHash } from "@reintersect/facehash";
import { Array } from "effect";
import { getContext, setContext } from "svelte";

const RECAP_FACES_KEY = Symbol("recap-faces");

const UNITS_PER_PX = 2.5;
const ROTATE_RANGE_DEG = 10;
const TRANSLATE_Z = 8 * UNITS_PER_PX;
const PERSPECTIVE = 500 * UNITS_PER_PX;
const RADIANS = Math.PI / 180;

const SPHERE_POSITIONS = [
  { x: -1, y: 1 },
  { x: 1, y: 1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: 0 },
  { x: 0, y: -1 },
  { x: -1, y: -1 },
  { x: 1, y: -1 },
] as const;

const FACE_VIEWBOXES = [
  { width: 63, height: 15 },
  { width: 71, height: 23 },
  { width: 82, height: 8 },
  { width: 63, height: 9 },
] as const;

const FACE_WIDTH = 60;
const INITIALS_GAP = 8;
const INITIALS_EM = 26;
const INITIALS_ASCENT = 21.75;
const FACE_Y_TRIM = [-0.96, -0.72, -0.48, -1.2] as const;
const BASELINE_TRIM = [-2.16, -2.64, -0.72, -1.68] as const;
const FACE_WEIGHT = [0.104, 0, 0] as const;
const TEXT_WEIGHT = [0.19, 0.036, 0] as const;
const SOFT_BASE = 0.32;
const SOFT_TILT = 1.4;
const TILE_GRID = 3;
const TILE_SPAN = 76;
const TILE_ORIGIN = (100 - TILE_SPAN) / 2;
const TILE_OVERLAP = 0.35;
const TILE_STEP = TILE_SPAN / TILE_GRID;

export const recapInitials = (name: string) =>
  name
    .split(/\s+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase();

interface TiltOptions {
  readonly rotateX: number;
  readonly rotateY: number;
}

const projector = ({ rotateX, rotateY }: TiltOptions) => {
  const cosX = Math.cos(rotateX);
  const sinX = Math.sin(rotateX);
  const cosY = Math.cos(rotateY);
  const sinY = Math.sin(rotateY);

  return (x: number, y: number) => {
    const rotatedX = cosY * x + sinY * TRANSLATE_Z;
    const depthY = -sinY * x + cosY * TRANSLATE_Z;
    const rotatedY = cosX * y - sinX * depthY;
    const depth = sinX * y + cosX * depthY;
    const w = 1 - depth / PERSPECTIVE;

    return [rotatedX / w, rotatedY / w] as const;
  };
};

const tileAt = (project: ReturnType<typeof projector>, index: number) => {
  const clipX = TILE_ORIGIN + (index % TILE_GRID) * TILE_STEP;
  const clipY = TILE_ORIGIN + Math.floor(index / TILE_GRID) * TILE_STEP;
  const centerU = clipX + TILE_STEP / 2 - 50;
  const centerV = clipY + TILE_STEP / 2 - 50;
  const [px, py] = project(centerU, centerV);
  const [xx, xy] = project(centerU + 1, centerV);
  const [yx, yy] = project(centerU, centerV + 1);
  const a = xx - px;
  const b = xy - py;
  const c = yx - px;
  const d = yy - py;
  const e = px - (a * centerU + c * centerV);
  const f = py - (b * centerU + d * centerV);

  return {
    clip: {
      x: clipX - TILE_OVERLAP,
      y: clipY - TILE_OVERLAP,
      size: TILE_STEP + TILE_OVERLAP * 2,
    },
    transform: `translate(50 50) matrix(${a.toFixed(5)} ${b.toFixed(5)} ${c.toFixed(5)} ${d.toFixed(5)} ${e.toFixed(4)} ${f.toFixed(4)}) translate(-50 -50)`,
  };
};

const softness = (axis: number) =>
  SOFT_BASE + SOFT_TILT * Math.abs(Math.sin(axis * ROTATE_RANGE_DEG * RADIANS));

export const recapFace = ({ seed, initials }: Pick<RecapFaceSeed, "seed" | "initials">) => {
  const hash = stringHash(seed);
  const faceIndex = hash % FACES.length;
  const viewBox = FACE_VIEWBOXES[faceIndex] ?? FACE_VIEWBOXES[0];
  const rotation = SPHERE_POSITIONS[hash % SPHERE_POSITIONS.length] ?? { x: 0, y: 0 };
  const faceHeight = (FACE_WIDTH * viewBox.height) / viewBox.width;
  const blockHeight = initials ? faceHeight + INITIALS_GAP + INITIALS_EM : faceHeight;
  const blockTop = (100 - blockHeight) / 2;
  const tilt = Math.abs(rotation.x) + Math.abs(rotation.y);
  const project = projector({
    rotateX: rotation.x * ROTATE_RANGE_DEG * RADIANS,
    rotateY: rotation.y * ROTATE_RANGE_DEG * RADIANS,
  });

  return {
    Face: FACES[faceIndex] ?? FACES[0],
    color: DEFAULT_COLORS[hash % DEFAULT_COLORS.length] ?? DEFAULT_COLORS[0],
    faceX: (100 - FACE_WIDTH) / 2,
    faceY: blockTop + (FACE_Y_TRIM[faceIndex] ?? 0),
    faceWidth: FACE_WIDTH,
    faceHeight,
    fontSize: INITIALS_EM,
    textBaseline:
      blockTop + faceHeight + INITIALS_GAP + INITIALS_ASCENT + (BASELINE_TRIM[faceIndex] ?? 0),
    faceWeight: ((FACE_WEIGHT[tilt] ?? 0) * viewBox.width) / FACE_WIDTH,
    textWeight: TEXT_WEIGHT[tilt] ?? 0,
    soft: `${softness(rotation.y)} ${softness(rotation.x)}`,
    tiles: Array.makeBy(TILE_GRID * TILE_GRID, (index) => tileAt(project, index)),
  };
};

interface RecapFaceSeedsOptions {
  readonly people: readonly RecapPerson[];
  readonly prefix: string;
}

export const recapFaceSeeds = ({ people, prefix }: RecapFaceSeedsOptions) => {
  const seeds = Array.map(
    people,
    (person, index): RecapFaceSeed => ({
      id: `${prefix}-${index}`,
      seed: person.memberId ?? person.id,
      initials: recapInitials(person.name),
    }),
  );

  return Array.dedupeWith(seeds, (left, right) => left.seed === right.seed);
};

export const provideRecapFaces = (lookup: RecapFaceLookup) => setContext(RECAP_FACES_KEY, lookup);

export const useRecapFaces = () => getContext<RecapFaceLookup | undefined>(RECAP_FACES_KEY);
