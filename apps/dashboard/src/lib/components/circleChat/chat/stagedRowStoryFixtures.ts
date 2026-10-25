import type { StagedUploads } from "@reintersect/database/browser";
import type { StagedRowState } from "$lib/components/chatSurface/staged/types";
import type { ChatComposerAttachment } from "$lib/components/circleChat/composer/types";
import type { ChatMessageRow } from "$lib/components/circleChat/types";
import { KAI, THEO } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";
import { message } from "./chatStoryFixtures";

export type StagedRowScenario =
  | "uploading"
  | "finishing"
  | "elsewhere"
  | "memo"
  | "album"
  | "video"
  | "grouped"
  | "notSent"
  | "notSentMemo"
  | "failed"
  | "failedMemo"
  | "failedElsewhere"
  | "queued"
  | "queuedFiles"
  | "queuedMemo";

export interface StagedRowStory {
  readonly before: ChatMessageRow;
  readonly row: ChatMessageRow;
  readonly uploads: StagedUploads;
  readonly grouped: boolean;
  readonly held: ReadonlyMap<string, Partial<ChatComposerAttachment>>;
  readonly status: StagedRowState;
  readonly head?: ChatMessageRow;
  readonly headUploads?: StagedUploads;
}

const STORY_DEVICE = "device-story-laptop";

const STORY_PREVIEW = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7c9cff"/><stop offset="1" stop-color="#f4a6c9"/></linearGradient></defs><rect width="1600" height="1000" fill="url(#g)"/></svg>',
)}`;

const KAI_ASKS_FOR_DECK = message({
  id: "kai-deck",
  author: KAI,
  minutes: 6,
  text: ["Can you drop the launch deck and the pricing sheet here?"],
});

const THEO_EARLIER = message({
  id: "theo-earlier",
  author: THEO,
  minutes: 2,
  text: ["Pulling them together now."],
});

const stagedMessage = (text: ReadonlyArray<string>) =>
  message({ id: "theo-staged", author: THEO, minutes: 1, text });

const HEAD_MESSAGE = message({
  id: "theo-head",
  author: THEO,
  minutes: 2,
  text: ["Here's the deck and the sheet."],
});

const DECK: StagedUploads[number] = {
  localId: "local-deck",
  deviceId: STORY_DEVICE,
  kind: "file",
  fileName: "Launch deck.pdf",
  mimeType: "application/pdf",
  size: 4_812_000,
};

const SHEET: StagedUploads[number] = {
  localId: "local-sheet",
  deviceId: STORY_DEVICE,
  kind: "file",
  fileName: "Pricing tiers.xlsx",
  mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  size: 182_000,
};

const SHOT = (index: number): StagedUploads[number] => ({
  localId: `local-shot-${index}`,
  deviceId: STORY_DEVICE,
  kind: "image",
  fileName: `Checkout ${index}.png`,
  mimeType: "image/png",
  size: 912_000,
});

const DEMO: StagedUploads[number] = {
  localId: "local-demo",
  deviceId: STORY_DEVICE,
  kind: "video",
  fileName: "Checkout walkthrough.mov",
  mimeType: "video/quicktime",
  size: 84_000_000,
  durationMs: 94_000,
};

const MEMO: StagedUploads[number] = {
  localId: "local-memo",
  deviceId: STORY_DEVICE,
  kind: "voice",
  fileName: "Voice memo.webm",
  mimeType: "audio/webm",
  size: 220_000,
  durationMs: 38_000,
  peaks: Array.from(
    { length: 64 },
    (_, index) =>
      Math.round((0.18 + 0.7 * Math.abs(Math.sin(index * 0.52) * Math.cos(index * 0.17))) * 1000) /
      1000,
  ),
};

const HELD_FILES: ReadonlyMap<string, Partial<ChatComposerAttachment>> = new Map([
  [DECK.localId, { progress: 38 }],
  [SHEET.localId, { progress: null }],
]);

export const STAGED_ROW_STORIES: Record<StagedRowScenario, StagedRowStory> = {
  uploading: {
    status: "uploading",
    before: KAI_ASKS_FOR_DECK,
    row: stagedMessage(["Here's the deck and the sheet."]),
    uploads: [SHOT(1), DECK, SHEET],
    grouped: false,
    held: new Map([...HELD_FILES, [SHOT(1).localId, { progress: 64, previewUrl: STORY_PREVIEW }]]),
  },
  finishing: {
    status: "uploading",
    before: KAI_ASKS_FOR_DECK,
    row: stagedMessage(["Here's the deck and the sheet."]),
    uploads: [DECK, SHEET],
    grouped: false,
    held: new Map<string, Partial<ChatComposerAttachment>>([
      [DECK.localId, { progress: 100 }],
      [SHEET.localId, { status: "uploaded", progress: 100 }],
    ]),
  },
  elsewhere: {
    status: "uploading",
    before: KAI_ASKS_FOR_DECK,
    row: stagedMessage(["Here's the deck and the sheet."]),
    uploads: [SHOT(1), DECK, SHEET],
    grouped: false,
    held: new Map(),
  },
  memo: {
    status: "uploading",
    before: KAI_ASKS_FOR_DECK,
    row: stagedMessage([]),
    uploads: [MEMO],
    grouped: false,
    held: new Map([[MEMO.localId, { progress: null }]]),
  },
  album: {
    status: "uploading",
    before: KAI_ASKS_FOR_DECK,
    row: stagedMessage(["Three checkout states, left to right."]),
    uploads: [SHOT(1), SHOT(2), SHOT(3)],
    grouped: false,
    held: new Map(
      [SHOT(1), SHOT(2), SHOT(3)].map(({ localId }, index) => [
        localId,
        { progress: 30 * (index + 1), previewUrl: STORY_PREVIEW },
      ]),
    ),
  },
  video: {
    status: "uploading",
    before: KAI_ASKS_FOR_DECK,
    row: stagedMessage(["Walkthrough of the new checkout."]),
    uploads: [DEMO],
    grouped: false,
    held: new Map([[DEMO.localId, { progress: 42 }]]),
  },
  grouped: {
    status: "uploading",
    before: THEO_EARLIER,
    row: stagedMessage(["Deck attached."]),
    uploads: [DECK],
    grouped: true,
    held: HELD_FILES,
  },
  notSent: {
    status: "notSent",
    before: KAI_ASKS_FOR_DECK,
    row: stagedMessage(["Here's the deck and the sheet."]),
    uploads: [SHOT(1), DECK, SHEET],
    grouped: false,
    held: new Map(),
  },
  notSentMemo: {
    status: "notSent",
    before: KAI_ASKS_FOR_DECK,
    row: stagedMessage([]),
    uploads: [MEMO],
    grouped: false,
    held: new Map(),
  },
  failed: {
    status: "failed",
    before: KAI_ASKS_FOR_DECK,
    row: stagedMessage(["Here's the deck and the sheet."]),
    uploads: [SHOT(1), DECK, SHEET],
    grouped: false,
    held: new Map<string, Partial<ChatComposerAttachment>>([
      [SHOT(1).localId, { status: "uploaded", progress: 100, previewUrl: STORY_PREVIEW }],
      [DECK.localId, { status: "failed" }],
      [SHEET.localId, { status: "uploaded", progress: 100 }],
    ]),
  },
  failedMemo: {
    status: "failed",
    before: KAI_ASKS_FOR_DECK,
    row: stagedMessage([]),
    uploads: [MEMO],
    grouped: false,
    held: new Map<string, Partial<ChatComposerAttachment>>([[MEMO.localId, { status: "failed" }]]),
  },
  failedElsewhere: {
    status: "failedElsewhere",
    before: KAI_ASKS_FOR_DECK,
    row: stagedMessage(["Here's the deck and the sheet."]),
    uploads: [SHOT(1), { ...DECK, failed: true }, SHEET],
    grouped: false,
    held: new Map(),
  },
  queued: {
    status: "queued",
    before: KAI_ASKS_FOR_DECK,
    head: HEAD_MESSAGE,
    headUploads: [DECK, SHEET],
    row: stagedMessage(["The pricing tab is the one to check first."]),
    uploads: [],
    grouped: true,
    held: HELD_FILES,
  },
  queuedFiles: {
    status: "queued",
    before: KAI_ASKS_FOR_DECK,
    head: HEAD_MESSAGE,
    headUploads: [DECK, SHEET],
    row: stagedMessage(["And the checkout screenshot."]),
    uploads: [SHOT(1)],
    grouped: true,
    held: new Map([...HELD_FILES, [SHOT(1).localId, { previewUrl: STORY_PREVIEW }]]),
  },
  queuedMemo: {
    status: "queued",
    before: KAI_ASKS_FOR_DECK,
    head: HEAD_MESSAGE,
    headUploads: [DECK, SHEET],
    row: stagedMessage([]),
    uploads: [MEMO],
    grouped: true,
    held: new Map([...HELD_FILES, [MEMO.localId, { progress: null }]]),
  },
};

export const heldAttachment = (
  upload: StagedUploads[number],
  held: Partial<ChatComposerAttachment>,
): ChatComposerAttachment => ({
  localId: upload.localId,
  kind: upload.kind,
  file: new File([], upload.fileName, { type: upload.mimeType }),
  fileName: upload.fileName,
  mimeType: upload.mimeType,
  fileSize: upload.size,
  status: "uploading",
  progress: null,
  ...held,
});
