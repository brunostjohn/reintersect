import type { EmbedFamily } from "./types";
import { Match, Schema } from "effect";

export const EMBED_PROVIDERS = [
  "youtube",
  "loom",
  "screenStudio",
  "spotify",
  "appleMusic",
  "x",
  "instagram",
] as const;

export type EmbedProvider = (typeof EMBED_PROVIDERS)[number];

export const EmbedProviderSchema = Schema.Literal(...EMBED_PROVIDERS);

export const EMBED_PROVIDER_NAMES: Readonly<Record<EmbedProvider, string>> = {
  youtube: "YouTube",
  loom: "Loom",
  screenStudio: "Screen Studio",
  spotify: "Spotify",
  appleMusic: "Apple Music",
  x: "X",
  instagram: "Instagram",
};

const YOUTUBE_VIDEO_ID_PATTERN = /^[\w-]{11}$/u;
const LOOM_VIDEO_ID_PATTERN = /^[a-f0-9]{32}$/u;
const SCREEN_STUDIO_SHARE_ID_PATTERN = /^[A-Za-z0-9]{4,32}$/u;
const SPOTIFY_ID_PATTERN = /^[A-Za-z0-9]{22}$/u;
const APPLE_MUSIC_STOREFRONT_PATTERN = /^[a-z]{2}$/u;
const APPLE_MUSIC_PATH_PATTERN =
  /^(?:(?:album|song)\/(?:[\w.~%-]+\/)?\d+|playlist\/(?:[\w.~%-]+\/)?pl\.[\w.-]+)$/u;
const APPLE_MUSIC_TRACK_ID_PATTERN = /^\d+$/u;
const X_STATUS_ID_PATTERN = /^\d{1,20}$/u;
const INSTAGRAM_CODE_PATTERN = /^[\w-]{1,64}$/u;

export const ScreenStudioShareIdSchema = Schema.String.pipe(
  Schema.pattern(SCREEN_STUDIO_SHARE_ID_PATTERN),
);

export const EmbedTargetSchema = Schema.Union(
  Schema.TaggedStruct("youtube", {
    id: Schema.String.pipe(Schema.pattern(YOUTUBE_VIDEO_ID_PATTERN)),
    startSeconds: Schema.NullOr(Schema.NonNegativeInt),
    shape: Schema.Literal("video", "short"),
  }),
  Schema.TaggedStruct("loom", { id: Schema.String.pipe(Schema.pattern(LOOM_VIDEO_ID_PATTERN)) }),
  Schema.TaggedStruct("screenStudio", { id: ScreenStudioShareIdSchema }),
  Schema.TaggedStruct("spotify", {
    kind: Schema.Literal("track", "album", "playlist", "episode", "show", "artist"),
    id: Schema.String.pipe(Schema.pattern(SPOTIFY_ID_PATTERN)),
  }),
  Schema.TaggedStruct("appleMusic", {
    storefront: Schema.String.pipe(Schema.pattern(APPLE_MUSIC_STOREFRONT_PATTERN)),
    kind: Schema.Literal("album", "playlist", "song"),
    path: Schema.String.pipe(Schema.pattern(APPLE_MUSIC_PATH_PATTERN)),
    trackId: Schema.NullOr(Schema.String.pipe(Schema.pattern(APPLE_MUSIC_TRACK_ID_PATTERN))),
  }).pipe(Schema.filter(({ kind, path }) => path.startsWith(`${kind}/`))),
  Schema.TaggedStruct("x", { statusId: Schema.String.pipe(Schema.pattern(X_STATUS_ID_PATTERN)) }),
  Schema.TaggedStruct("instagram", {
    kind: Schema.Literal("post", "reel"),
    code: Schema.String.pipe(Schema.pattern(INSTAGRAM_CODE_PATTERN)),
  }),
);

export type EmbedTarget = typeof EmbedTargetSchema.Type;

export type IframeEmbedTarget = Exclude<EmbedTarget, { readonly _tag: "screenStudio" }>;

const EMBED_FAMILIES: Readonly<Record<EmbedProvider, EmbedFamily>> = {
  youtube: "video",
  loom: "video",
  screenStudio: "video",
  spotify: "audio",
  appleMusic: "audio",
  x: "social",
  instagram: "social",
};

const SPOTIFY_COMPACT_KINDS: ReadonlyArray<string> = ["track", "episode"];
const SPOTIFY_COMPACT_HEIGHT = 152;
const SPOTIFY_FULL_HEIGHT = 352;
const APPLE_MUSIC_TRACK_HEIGHT = 175;
const APPLE_MUSIC_COLLECTION_HEIGHT = 450;
const LANDSCAPE_ASPECT_RATIO = 16 / 9;
const PORTRAIT_ASPECT_RATIO = 9 / 16;

export const embedFamily = (target: EmbedTarget) => EMBED_FAMILIES[target._tag];

export const isIframeEmbed = (target: EmbedTarget): target is IframeEmbedTarget =>
  target._tag !== "screenStudio";

export const embedFixedHeight = (target: EmbedTarget) =>
  Match.value(target).pipe(
    Match.tag("spotify", ({ kind }) =>
      SPOTIFY_COMPACT_KINDS.includes(kind) ? SPOTIFY_COMPACT_HEIGHT : SPOTIFY_FULL_HEIGHT,
    ),
    Match.tag("appleMusic", ({ kind, trackId }) =>
      kind === "song" || trackId !== null
        ? APPLE_MUSIC_TRACK_HEIGHT
        : APPLE_MUSIC_COLLECTION_HEIGHT,
    ),
    Match.orElse(() => null),
  );

export const embedAspectRatio = (target: EmbedTarget) =>
  Match.value(target).pipe(
    Match.tag("youtube", ({ shape }) =>
      shape === "short" ? PORTRAIT_ASPECT_RATIO : LANDSCAPE_ASPECT_RATIO,
    ),
    Match.orElse(() => null),
  );
