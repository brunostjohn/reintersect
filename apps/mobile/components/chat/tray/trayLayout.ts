import type { MessageAttachmentView } from "@/components/chat/model/types";
import { VIDEO_MAX_HEIGHT } from "@reintersect/tiptap/isomorphic";
import { Array, Option } from "effect";

export const TRAY_MAX_WIDTH = 448;

export const ALBUM_GUTTER = 2;

const ALBUM_VISIBLE_MAX = 4;
const SINGLE_MAX_HEIGHT = 320;
const FILE_GRID_COLUMNS = 2;
const DOC_EXCERPT_LENGTH = 200;
const SINGLE_ASPECT_MIN = 3 / 4;
const SINGLE_ASPECT_MAX = 16 / 9;
const SINGLE_ASPECT_FALLBACK = 4 / 3;
const VIDEO_ASPECT_FALLBACK = 16 / 9;
const TRAILING_BREAK = /[\s.,;:!?…-]+$/u;

export type AlbumShape = "single" | "pair" | "trio" | "quad";

export type AlbumDirection = "row" | "column";

type AspectSource = Pick<MessageAttachmentView, "width" | "height">;

interface AlbumGrid {
  readonly direction: AlbumDirection;
  readonly aspectRatio: number;
  readonly groups: ReadonlyArray<ReadonlyArray<number>>;
}

const SHAPES: Record<number, AlbumShape> = { 1: "single", 2: "pair", 3: "trio" };

const GRIDS: Record<AlbumShape, AlbumGrid> = {
  single: { direction: "row", aspectRatio: 1, groups: [[0]] },
  pair: { direction: "row", aspectRatio: 2, groups: [[0], [1]] },
  trio: { direction: "row", aspectRatio: 3 / 2, groups: [[0], [1, 2]] },
  quad: {
    direction: "column",
    aspectRatio: 3 / 2,
    groups: [
      [0, 1],
      [2, 3],
    ],
  },
};

export const albumLayout = (count: number) => {
  const visible = Math.min(count, ALBUM_VISIBLE_MAX);

  return {
    shape: SHAPES[visible] ?? "quad",
    visible,
    overflow: Math.max(0, count - ALBUM_VISIBLE_MAX),
  };
};

export const crossDirection = (direction: AlbumDirection) =>
  direction === "row" ? "column" : "row";

export const albumGrid = <T>(items: ReadonlyArray<T>) => {
  const layout = albumLayout(items.length);
  const grid = GRIDS[layout.shape];
  const slot = (index: number) =>
    Option.map(Array.get(items, index), (item) => ({
      item,
      index,
      overflow: index === layout.visible - 1 ? layout.overflow : 0,
    }));

  return {
    ...layout,
    direction: grid.direction,
    aspectRatio: grid.aspectRatio,
    groups: Array.map(grid.groups, (group) => Array.filterMap(group, slot)),
  };
};

const knownAspect = ({ width, height }: AspectSource) =>
  width !== undefined && height !== undefined && width > 0 && height > 0
    ? width / height
    : undefined;

export const singleAspect = (view: AspectSource) => {
  const aspect = knownAspect(view) ?? SINGLE_ASPECT_FALLBACK;

  return Math.min(SINGLE_ASPECT_MAX, Math.max(SINGLE_ASPECT_MIN, aspect));
};

export const singleFrame = (view: AspectSource) => {
  const aspectRatio = singleAspect(view);

  return { aspectRatio, maxWidth: SINGLE_MAX_HEIGHT * aspectRatio };
};

export const videoFrame = (view: AspectSource) => {
  const aspectRatio = knownAspect(view) ?? VIDEO_ASPECT_FALLBACK;

  return {
    aspectRatio,
    maxWidth: Math.min(TRAY_MAX_WIDTH, Math.round(VIDEO_MAX_HEIGHT * aspectRatio)),
  };
};

export const fileGridRows = <T>(items: ReadonlyArray<T>) =>
  Array.map(Array.chunksOf(items, FILE_GRID_COLUMNS), (cells) => ({
    cells,
    spacers: FILE_GRID_COLUMNS - cells.length,
  }));

export const docExcerpt = (text: string) => {
  const flat = text.replace(/\s+/gu, " ").trim();

  if (flat.length <= DOC_EXCERPT_LENGTH) return { text: flat, truncated: false };

  const cut = flat.slice(0, DOC_EXCERPT_LENGTH);
  const lastSpace = cut.lastIndexOf(" ");
  const words = lastSpace > DOC_EXCERPT_LENGTH / 2 ? cut.slice(0, lastSpace) : cut;

  return { text: words.replace(TRAILING_BREAK, ""), truncated: true };
};

export const isVideoView = ({ mimeType }: Pick<MessageAttachmentView, "mimeType">) =>
  mimeType.startsWith("video/");
