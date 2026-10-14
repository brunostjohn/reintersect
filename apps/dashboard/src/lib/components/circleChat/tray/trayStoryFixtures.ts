// i18n-ignore-file: story fixture content standing in for uploaded files and pasted text
import type { VideoAssetData, VideoPlayback, VideoTranscript } from "@reintersect/tiptap-svelte";
import type { VideoMarker } from "@reintersect/ui/video-player";
import type { MessageAttachmentView } from "$lib/components/agents/model";
import type { AttachmentTrayItem } from "$lib/components/circleChat/types";
import { FILE_PREVIEW_FIXTURES } from "@reintersect/ui/file-preview/fixtures";
import { Array } from "effect";

const BLURHASHES = [
  "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
  "LGF5]+Yk^6#M@-5c,1J5@[or[Q6.",
  "L6PZfSi_.AyE_3t7t7R**0o#DgR4",
  "LKO2?U%2Tw=w]~RBVZRi};RPxuwH",
] as const;

const blurhashFor = (seed: string) =>
  BLURHASHES[[...seed].reduce((sum, char) => sum + char.charCodeAt(0), 0) % BLURHASHES.length];

interface PhotoOptions {
  readonly seed: string;
  readonly width: number;
  readonly height: number;
}

export const photo = ({ seed, width, height }: PhotoOptions): MessageAttachmentView => ({
  fileUploadId: `photo-${seed}`,
  fileName: `${seed}.jpg`,
  mimeType: "image/jpeg",
  fileSize: 1_400_000,
  previewUrl: `https://picsum.photos/seed/${seed}/${width}/${height}`,
  downloadable: false,
  width,
  height,
  blurhash: blurhashFor(seed),
});

const loadingPhoto = (options: PhotoOptions): MessageAttachmentView => ({
  ...photo(options),
  fileUploadId: `loading-${options.seed}`,
  previewUrl: undefined,
});

const media = (view: MessageAttachmentView): AttachmentTrayItem => ({ kind: "media", view });

const file = (fileName: string, mimeType: string, fileSize: number): AttachmentTrayItem => ({
  kind: "file",
  view: { fileUploadId: `file-${fileName}`, fileName, mimeType, fileSize, downloadable: false },
});

type PreviewFixture = "pdf" | "docx" | "xlsx" | "pptx" | "pages" | "odt" | "ods";

const previewFile = (fileName: string, fixture: PreviewFixture): AttachmentTrayItem => ({
  kind: "file",
  view: {
    fileUploadId: `file-${fileName}`,
    fileName,
    mimeType: FILE_PREVIEW_FIXTURES[fixture].mimeType,
    fileSize: FILE_PREVIEW_FIXTURES[fixture].size,
    previewUrl: FILE_PREVIEW_FIXTURES[fixture].url,
    downloadable: true,
  },
});

const LANDSCAPE = photo({ seed: "launch-hero", width: 1600, height: 900 });
const PORTRAIT = photo({ seed: "launch-phone", width: 900, height: 1600 });
const SQUARE = photo({ seed: "launch-team", width: 1200, height: 1200 });

const ALBUM_SEEDS = ["standup", "whiteboard", "offsite", "cafe", "demo", "banner", "lisbon"];

const ALBUM = Array.map(ALBUM_SEEDS, (seed) => media(photo({ seed, width: 1200, height: 900 })));

export const TRAY_SINGLE_LANDSCAPE: ReadonlyArray<AttachmentTrayItem> = [media(LANDSCAPE)];

export const TRAY_SINGLE_PORTRAIT: ReadonlyArray<AttachmentTrayItem> = [media(PORTRAIT)];

export const TRAY_PAIR: ReadonlyArray<AttachmentTrayItem> = [media(LANDSCAPE), media(SQUARE)];

export const TRAY_TRIO: ReadonlyArray<AttachmentTrayItem> = ALBUM.slice(0, 3);

export const TRAY_QUAD: ReadonlyArray<AttachmentTrayItem> = ALBUM.slice(0, 4);

export const TRAY_OVERFLOW: ReadonlyArray<AttachmentTrayItem> = ALBUM;

export const TRAY_LOADING_SINGLE: ReadonlyArray<AttachmentTrayItem> = [
  media(loadingPhoto({ seed: "launch-hero", width: 1600, height: 900 })),
];

export const TRAY_LOADING_ALBUM: ReadonlyArray<AttachmentTrayItem> = Array.map(
  ALBUM_SEEDS.slice(0, 3),
  (seed) => media(loadingPhoto({ seed, width: 1200, height: 900 })),
);

export const TRAY_BROKEN_SINGLE: ReadonlyArray<AttachmentTrayItem> = [
  media({
    ...photo({ seed: "launch-broken", width: 1600, height: 900 }),
    fileUploadId: "broken-launch",
    previewUrl: "data:image/png;base64,AAAA",
  }),
];

export const STORY_VIDEO_READY_ID = "video-demo-cut";

export const STORY_VIDEO_PREPARING_ID = "video-standup-recording";

export const TRAY_VIDEO: ReadonlyArray<AttachmentTrayItem> = [
  media({
    fileUploadId: STORY_VIDEO_READY_ID,
    fileName: "demo-cut-1m25.mp4",
    mimeType: "video/mp4",
    fileSize: 48_000_000,
    downloadable: false,
    width: 1920,
    height: 1080,
  }),
];

export const TRAY_VIDEO_PREPARING: ReadonlyArray<AttachmentTrayItem> = [
  media({
    fileUploadId: STORY_VIDEO_PREPARING_ID,
    fileName: "standup-recording.mov",
    mimeType: "video/quicktime",
    fileSize: 210_000_000,
    downloadable: false,
    width: 1920,
    height: 1080,
  }),
];

export const TRAY_FILE_PREVIEWS: ReadonlyArray<AttachmentTrayItem> = [
  previewFile("launch-plan.pdf", "pdf"),
  previewFile("maker-comment.docx", "docx"),
  previewFile("pricing-model.xlsx", "xlsx"),
  previewFile("launch-week-all-hands.pptx", "pptx"),
];

export const TRAY_MORE_PREVIEWS: ReadonlyArray<AttachmentTrayItem> = [
  previewFile("press-release.pages", "pages"),
  previewFile("partner-brief.odt", "odt"),
  previewFile("seat-forecast.ods", "ods"),
];

export const TRAY_FILE_UNAVAILABLE: ReadonlyArray<AttachmentTrayItem> = [
  {
    kind: "file",
    view: {
      fileUploadId: "file-board-deck-broken",
      fileName: "board-deck.pdf",
      mimeType: "application/pdf",
      fileSize: 4_200_000,
      previewUrl: "data:application/pdf;base64,AAAA",
      downloadable: true,
    },
  },
];

export const TRAY_FILES: ReadonlyArray<AttachmentTrayItem> = [
  previewFile("launch-plan.pdf", "pdf"),
  previewFile("pricing-model.xlsx", "xlsx"),
  file("press-kit.zip", "application/zip", 31_000_000),
];

export const TRAY_PLAIN_FILES: ReadonlyArray<AttachmentTrayItem> = [
  file("press-kit.zip", "application/zip", 31_000_000),
  file("launch-teaser.mp3", "audio/mpeg", 2_400_000),
  file("investor-update.pdf", "application/pdf", 2_300_000),
];

export const TRAY_DOC: ReadonlyArray<AttachmentTrayItem> = [
  {
    kind: "doc",
    view: {
      fileUploadId: "doc-maker-comment",
      fileName: "maker-comment.txt",
      mimeType: "text/plain",
      fileSize: 5200,
      downloadable: false,
    },
    excerpt:
      "We built Reintersect because our own Slack turned into a junk drawer. Every decision we made lived in a thread nobody could find a week later.\nSo we stopped asking people to write posts.",
  },
];

export const TRAY_TEXT_DOCS: ReadonlyArray<AttachmentTrayItem> = [
  ...TRAY_DOC,
  {
    kind: "doc",
    view: {
      fileUploadId: "doc-launch-checklist",
      fileName: "launch-checklist.md",
      mimeType: "text/markdown",
      fileSize: 2400,
      downloadable: false,
    },
    excerpt:
      "# Launch checklist\n- PH listing: tagline, gallery, maker comment\n- HN post goes up at 6am PT\n- Status page and on-call rota confirmed\n- Pricing banner live on staging",
  },
  {
    kind: "doc",
    view: {
      fileUploadId: "doc-signups-by-day",
      fileName: "signups-by-day.csv",
      mimeType: "text/csv",
      fileSize: 1900,
      downloadable: false,
    },
    excerpt:
      "day,signups,activated\n2026-10-06,412,188\n2026-10-07,438,201\n2026-10-08,502,236\n2026-10-09,611,290",
  },
];

export const TRAY_DOC_WITHOUT_EXCERPT: ReadonlyArray<AttachmentTrayItem> = [
  {
    kind: "doc",
    view: {
      fileUploadId: "doc-incident-log",
      fileName: "incident-log.txt",
      mimeType: "text/plain",
      fileSize: 18_400,
      downloadable: false,
    },
    excerpt: null,
  },
];

export const TRAY_MIXED: ReadonlyArray<AttachmentTrayItem> = [
  ...TRAY_TRIO,
  ...TRAY_DOC,
  ...TRAY_FILES.slice(0, 2),
];

export const TRAY_EVERY_FILE: ReadonlyArray<AttachmentTrayItem> = [
  ...TRAY_DOC,
  ...TRAY_FILE_PREVIEWS,
  ...TRAY_PLAIN_FILES.slice(0, 1),
];

export const TRAY_MIXED_SIX_FILES: ReadonlyArray<AttachmentTrayItem> = [
  ...TRAY_TRIO,
  ...TRAY_EVERY_FILE,
];

export const TRAY_PORTRAIT_AND_FILES: ReadonlyArray<AttachmentTrayItem> = [
  media(PORTRAIT),
  ...TRAY_FILES.slice(0, 2),
];

export const TRAY_MIXED_LOADING: ReadonlyArray<AttachmentTrayItem> = [
  ...TRAY_LOADING_ALBUM,
  ...TRAY_DOC_WITHOUT_EXCERPT,
  ...TRAY_FILE_UNAVAILABLE,
];

const MUX_DEMO_PLAYBACK_ID = "DS00Spx1CV902MCtPj5WknGlR102V5HFkDe";

const VIDEO_DURATION_MS = 65_000;

export const STORY_VIDEO_ASSETS: ReadonlyMap<string, VideoAssetData> = new Map([
  [
    STORY_VIDEO_READY_ID,
    {
      status: "ready",
      playbackId: MUX_DEMO_PLAYBACK_ID,
      aspectRatio: "16:9",
      durationMs: VIDEO_DURATION_MS,
      transcriptStatus: "Ready",
      posterUrl: null,
      blurhash: BLURHASHES[0],
    },
  ],
  [
    STORY_VIDEO_PREPARING_ID,
    {
      status: "preparing",
      playbackId: null,
      aspectRatio: "16:9",
      durationMs: null,
      transcriptStatus: "None",
      posterUrl: null,
      blurhash: BLURHASHES[3],
    },
  ],
]);

export const STORY_VIDEO_PLAYBACK: ReadonlyMap<string, VideoPlayback> = new Map([
  [
    STORY_VIDEO_READY_ID,
    {
      status: "ready",
      playbackId: MUX_DEMO_PLAYBACK_ID,
      tokens: { playback: "", thumbnail: "", storyboard: "" },
      expiresAt: null,
      durationMs: VIDEO_DURATION_MS,
      aspectRatio: "16:9",
    },
  ],
]);

export const STORY_VIDEO_TRANSCRIPT: VideoTranscript = {
  transcriptStatus: "Ready",
  cues: [
    { seq: 0, startMs: 0, endMs: 4000, text: "This is the cut we ship with the launch post." },
    {
      seq: 1,
      startMs: 4000,
      endMs: 9500,
      text: "First the circle chat, then a conversation forming.",
    },
    { seq: 2, startMs: 9500, endMs: 16_000, text: "Here the decision gets written down for us." },
    { seq: 3, startMs: 16_000, endMs: 24_000, text: "And the agent picks up the follow-up work." },
  ],
};

const marker = (id: string, emoji: string, timeMs: number, actorName: string): VideoMarker => ({
  id,
  emoji,
  timeMs,
  actorName,
  actorImage: null,
  own: false,
});

export const STORY_MOMENT_MARKERS: ReadonlyArray<VideoMarker> = [
  marker("moment-1", "🔥", 4000, "Ada Okafor"),
  marker("moment-2", "👀", 4400, "Kai Brennan"),
  marker("moment-3", "🎉", 21_000, "Mira Santos"),
];
