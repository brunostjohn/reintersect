import type { FilePreviewUrls } from "@reintersect/ui/file-preview";
import type { MessageAttachmentView } from "$lib/components/agents/model";
import { VIDEO_MAX_HEIGHT } from "@reintersect/tiptap/isomorphic";

export const ALBUM_VISIBLE_MAX = 4;

const SINGLE_ASPECT_MIN = 3 / 4;
const SINGLE_ASPECT_MAX = 16 / 9;
const SINGLE_ASPECT_FALLBACK = 4 / 3;
const VIDEO_ASPECT_FALLBACK = 16 / 9;
const VIDEO_FRAME_MAX = "28rem";
const SINGLE_MAX_HEIGHT = "20rem";
const BYTES_PER_WORD = 6;
const WORDS_PER_MINUTE = 230;
const TRAILING_BREAK = /[\s.,;:!?…-]+$/u;

export const DOC_EXCERPT_LENGTH = 200;

export type AlbumShape = "single" | "pair" | "trio" | "quad";

const SHAPES: Record<number, AlbumShape> = { 1: "single", 2: "pair", 3: "trio" };

export const albumLayout = (count: number) => {
  const visible = Math.min(count, ALBUM_VISIBLE_MAX);

  return {
    shape: SHAPES[visible] ?? "quad",
    visible,
    overflow: Math.max(0, count - ALBUM_VISIBLE_MAX),
  };
};

const knownAspect = ({ width, height }: Pick<MessageAttachmentView, "width" | "height">) =>
  width !== undefined && height !== undefined && width > 0 && height > 0
    ? width / height
    : undefined;

export const singleAspect = (view: Pick<MessageAttachmentView, "width" | "height">) => {
  const aspect = knownAspect(view);

  return aspect === undefined
    ? SINGLE_ASPECT_FALLBACK
    : Math.min(SINGLE_ASPECT_MAX, Math.max(SINGLE_ASPECT_MIN, aspect));
};

export const singleWidth = (view: Pick<MessageAttachmentView, "width" | "height">) =>
  `min(100%, calc(${SINGLE_MAX_HEIGHT} * ${singleAspect(view)}))`;

export const videoFrameWidth = (view: Pick<MessageAttachmentView, "width" | "height">) =>
  `min(${VIDEO_FRAME_MAX}, ${Math.round(VIDEO_MAX_HEIGHT * (knownAspect(view) ?? VIDEO_ASPECT_FALLBACK))}px)`;

export const readingMinutes = (fileSize: number) =>
  Math.max(1, Math.round(fileSize / BYTES_PER_WORD / WORDS_PER_MINUTE));

export const docExcerpt = (text: string) => {
  const flat = text.replace(/\s+/gu, " ").trim();

  if (flat.length <= DOC_EXCERPT_LENGTH) return { text: flat, truncated: false };

  const cut = flat.slice(0, DOC_EXCERPT_LENGTH);
  const lastSpace = cut.lastIndexOf(" ");
  const words = lastSpace > DOC_EXCERPT_LENGTH / 2 ? cut.slice(0, lastSpace) : cut;

  return { text: words.replace(TRAILING_BREAK, ""), truncated: true };
};

export const isVideoView = ({ mimeType }: MessageAttachmentView) => mimeType.startsWith("video/");

export const directPreviewUrls = ({ previewUrl }: MessageAttachmentView) =>
  previewUrl === undefined
    ? undefined
    : ({ inline: previewUrl, content: "direct" } satisfies FilePreviewUrls);
