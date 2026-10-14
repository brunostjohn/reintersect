// i18n-ignore-file: story fixture content standing in for uploaded files and pasted text
import type { JSONContent } from "@tiptap/core";
import type { TrayFileSource } from "$lib/components/circleChat/rowContent";
import type { FakeStreamRow } from "$lib/story/chatPlayground/chatRowFixtures";
import { Array } from "effect";
import { messageContent } from "$lib/components/circleChat/rowContent";
import { STREAM_STORY_ROWS, streamMessageIdOf } from "./streamStoryFixtures";

interface UploadOptions {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly size?: readonly [number, number];
  readonly pageCount?: number;
  readonly blurhash?: string;
}

const upload = (options: UploadOptions): TrayFileSource => ({
  id: options.id,
  fileName: options.fileName,
  mimeType: options.mimeType,
  fileSize: options.fileSize,
  objectUrl: `unfinished/${options.fileName}`,
  width: options.size?.[0] ?? null,
  height: options.size?.[1] ?? null,
  blurhash: options.blurhash ?? null,
  pageCount: options.pageCount ?? null,
  renderedPageCount: 0,
  imageAnimated: null,
});

const still = (seed: string, blurhash: string) =>
  upload({
    id: `upload-${seed}`,
    fileName: `${seed}.png`,
    mimeType: "image/png",
    fileSize: 1_200_000,
    size: [1600, 1000],
    blurhash,
  });

const MAKER_COMMENT_PREVIEW =
  "We built Reintersect because our own Slack turned into a junk drawer. Every decision we made lived in a thread nobody could find a week later.\nSo we stopped asking people to write posts. You chat like you do now, and Reintersect reads it like a board.";

interface StoryTray {
  readonly files: ReadonlyArray<TrayFileSource>;
  readonly previews?: Readonly<Record<string, string>>;
}

const TRAYS: Readonly<Record<string, StoryTray>> = {
  m48: {
    files: [
      still("hero-subhead-desktop", "LEHV6nWB2yk8pyo0adR*.7kCMdnj"),
      still("hero-subhead-phone", "LGF5]+Yk^6#M@-5c,1J5@[or[Q6."),
    ],
  },
  m60: {
    files: [
      upload({
        id: "upload-maker-comment",
        fileName: "maker-comment.txt",
        mimeType: "text/plain",
        fileSize: 5200,
      }),
    ],
    previews: { "upload-maker-comment": MAKER_COMMENT_PREVIEW },
  },
  m64: {
    files: [
      still("demo-cut-0-31", "L6PZfSi_.AyE_3t7t7R**0o#DgR4"),
      still("demo-cut-0-50", "LKO2?U%2Tw=w]~RBVZRi};RPxuwH"),
      still("demo-cut-1-12", "LEHV6nWB2yk8pyo0adR*.7kCMdnj"),
    ],
  },
  m68: {
    files: [
      upload({
        id: "upload-demo-4k",
        fileName: "demo-cut-4k.zip",
        mimeType: "application/zip",
        fileSize: 412_000_000,
      }),
    ],
  },
  m76: {
    files: [
      upload({
        id: "upload-launch-plan",
        fileName: "launch-plan.pdf",
        mimeType: "application/pdf",
        fileSize: 1_180_000,
        pageCount: 2,
      }),
      upload({
        id: "upload-pricing-model",
        fileName: "pricing-model.xlsx",
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        fileSize: 6250,
      }),
    ],
  },
};

const uploadNode = (file: TrayFileSource, previews: StoryTray["previews"]): JSONContent => ({
  type: file.mimeType.startsWith("image/") ? "image" : "file",
  attrs: { id: file.id, title: file.fileName, preview: previews?.[file.id] ?? null },
});

const withTray = (row: FakeStreamRow, tray: StoryTray): FakeStreamRow => {
  if (row.message === undefined) return row;

  const content = messageContent(row.message.content);

  return {
    ...row,
    message: {
      ...row.message,
      content: {
        ...content,
        content: [
          ...(content.content ?? []),
          ...Array.map(tray.files, (file) => uploadNode(file, tray.previews)),
        ],
      },
      attachments: tray.files,
    },
  };
};

const TRAY_BY_MESSAGE = new Map(
  Array.map(Object.entries(TRAYS), ([id, tray]) => [streamMessageIdOf(id), tray] as const),
);

export const STREAM_ATTACHMENT_ROWS = Array.map(STREAM_STORY_ROWS, (row) => {
  const tray = TRAY_BY_MESSAGE.get(row.messageId ?? "");

  return tray === undefined ? row : withTray(row, tray);
});
