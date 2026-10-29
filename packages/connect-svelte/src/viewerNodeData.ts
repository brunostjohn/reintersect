import type { ImageVariantFormat } from "@reintersect/effect/imageVariants";
import type { ProvenanceMessageSourceKind } from "@reintersect/tiptap/isomorphic";
import type {
  CallQuoteSourceData,
  CallSummarySourceData,
  CircleMentionData,
  CitationSourceData,
  CustomEmojiRecord,
  CustomEmojiSource,
  PersonMentionData,
  PostMentionData,
  VideoAssetData,
  VideoPlayback,
  VideoPlaybackStatus,
} from "@reintersect/tiptap-svelte/adapters";
import type { TextReactionMarkerGroup } from "@reintersect/tiptap-svelte/textReactionMarkers";
import type {
  ViewCall,
  ViewCircle,
  ViewCustomEmojiResource,
  ViewFileResource,
  ViewMentionResource,
  ViewQuoteResource,
  ViewResources,
  ViewTextReactionGroup,
  ViewVideoResource,
} from "./types";
import { connectViewMentionKey, connectViewQuoteKey } from "@reintersect/effect/schema/connectView";
import { textDocument } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { Array, Option, Predicate, pipe, Record } from "effect";
import { resolveBackendUrl, resolveNullableBackendUrl } from "./backendUrl";

type ViewMentionKind = Exclude<ViewMentionResource["kind"], "hidden">;

export type ViewMentionOf<K extends ViewMentionKind> = Extract<
  ViewMentionResource,
  { readonly kind: K }
>;

type VisibleQuote = Extract<ViewQuoteResource, { readonly visible: true }>;

type QuotedMessageKind = Extract<ProvenanceMessageSourceKind, "post" | "reply">;

const RELATIVE_URL_BASE = "https://connect-viewer.invalid";

const PLAYBACK_STATUSES = {
  Uploading: "uploading",
  Preparing: "preparing",
  Ready: "ready",
  Errored: "errored",
} as const satisfies Record.ReadonlyRecord<ViewVideoResource["status"], VideoPlaybackStatus>;

const viewerHref = (viewerPath: string) => (viewerPath === "" ? undefined : viewerPath);

export interface MentionLookup<K extends ViewMentionKind> {
  readonly resources: ViewResources;
  readonly kind: K;
  readonly id: string;
}

export const mentionOf = <K extends ViewMentionKind>({ resources, kind, id }: MentionLookup<K>) =>
  pipe(
    Record.get(resources.mentions, connectViewMentionKey({ itemType: kind, id })),
    Option.filter((mention): mention is ViewMentionOf<K> => mention.kind === kind),
    Option.getOrUndefined,
  );

export interface PersonMentionOptions {
  readonly mention: ViewMentionOf<"person">;
  readonly backendUrl: string;
}

export const personMentionData = ({ mention, backendUrl }: PersonMentionOptions) =>
  ({
    name: mention.name,
    imageUrl: resolveNullableBackendUrl(backendUrl, mention.avatarUrl) ?? undefined,
    imageSrcset: undefined,
    href: undefined,
    role: null,
    subtitle: null,
    timeZone: null,
  }) satisfies PersonMentionData;

export interface ViewerCircleLink {
  readonly circle: ViewCircle | undefined;
  readonly homeHref: string;
}

const circleData = ({ circle, homeHref }: ViewerCircleLink) =>
  Option.getOrUndefined(
    Option.map(Option.fromNullable(circle), ({ connectionId, circleName, circleEmoji }) => ({
      id: connectionId,
      name: circleName,
      emoji: circleEmoji,
      href: homeHref,
    })),
  );

export interface PostMentionOptions extends ViewerCircleLink {
  readonly mention: ViewMentionOf<"post">;
  readonly backendUrl: string;
}

export const postMentionData = ({ mention, backendUrl, ...link }: PostMentionOptions) =>
  ({
    title: textDocument(mention.title),
    content: null,
    createdAt: Date.parse(mention.createdAt),
    replyCount: mention.replyCount,
    href: viewerHref(mention.viewerPath),
    circle: circleData(link),
    author: {
      id: mention.author.id,
      kind: mention.author.kind,
      name: mention.author.name,
      imageUrl: resolveNullableBackendUrl(backendUrl, mention.author.avatarUrl) ?? undefined,
      imageSrcset: undefined,
      href: undefined,
    },
  }) satisfies PostMentionData;

export interface CircleMentionOptions extends ViewerCircleLink {
  readonly mention: ViewMentionOf<"circle">;
}

export const circleMentionData = ({ mention, circle, homeHref }: CircleMentionOptions) =>
  ({
    name: mention.name,
    emoji: circle?.circleEmoji ?? null,
    description: circle?.circleDescription ?? null,
    href: homeHref,
  }) satisfies CircleMentionData;

export interface QuoteLookup {
  readonly resources: ViewResources;
  readonly kind: ProvenanceMessageSourceKind;
  readonly ref: string;
}

export interface ViewerQuote {
  readonly key: string;
  readonly quote: VisibleQuote;
}

export const quoteOf = ({ resources, kind, ref }: QuoteLookup) =>
  pipe(
    Option.liftPredicate(
      kind,
      (source): source is QuotedMessageKind => source === "post" || source === "reply",
    ),
    Option.map((source) => connectViewQuoteKey({ kind: source, id: ref })),
    Option.flatMap((key) =>
      pipe(
        Record.get(resources.quotes, key),
        Option.filter((quote): quote is VisibleQuote => quote.visible),
        Option.map((quote): ViewerQuote => ({ key, quote })),
      ),
    ),
    Option.getOrUndefined,
  );

export interface CitationSourceOptions extends ViewerQuote {
  readonly backendUrl: string;
}

const timeOf = (value: string | null) =>
  Option.getOrNull(Option.map(Option.fromNullable(value), Date.parse));

export const citationSourceData = ({ key, quote, backendUrl }: CitationSourceOptions) =>
  ({
    message: {
      authorId: null,
      author: {
        id: key,
        kind: "member",
        name: quote.authorName,
        imageUrl: resolveNullableBackendUrl(backendUrl, quote.authorAvatarUrl) ?? undefined,
      },
      content: quote.content,
      createdAt: timeOf(quote.createdAt),
      editedAt: timeOf(quote.editedAt),
    },
    href: viewerHref(quote.viewerPath),
  }) satisfies CitationSourceData;

export const callOf = (resources: ViewResources, callId: string) =>
  Option.getOrUndefined(Record.get(resources.calls, callId));

export const callQuoteSourceData = ({ recapPath }: ViewCall) =>
  ({ href: recapPath ?? undefined }) satisfies CallQuoteSourceData;

export const callSummarySourceData = ({ title, summary, recapPath }: ViewCall) =>
  ({
    title: pipe(
      Option.fromNullable(title),
      Option.map((text) => text.trim()),
      Option.filter((text) => text !== ""),
      Option.getOrUndefined,
    ),
    summary,
    href: recapPath,
  }) satisfies CallSummarySourceData;

export interface CustomEmojiOptions {
  readonly id: string;
  readonly emoji: ViewCustomEmojiResource;
}

export const customEmojiRecord = ({ id, emoji }: CustomEmojiOptions) =>
  ({
    id,
    name: emoji.name,
    aliases: [],
    teamId: null,
    src: emoji.src,
    srcset: emoji.srcset === "" ? undefined : emoji.srcset,
    animated: false,
    colourMap: null,
    meaning: null,
    caption: null,
    addedByMemberId: null,
    createdAt: 0,
    deletedAt: emoji.deletedAt === null ? null : Date.parse(emoji.deletedAt),
  }) satisfies CustomEmojiRecord;

export const customEmojiByName = (resources: ViewResources, name: string) =>
  Option.getOrUndefined(
    Option.map(
      Array.findFirst(Record.toEntries(resources.customEmoji), ([, emoji]) => emoji.name === name),
      ([id, emoji]) => customEmojiRecord({ id, emoji }),
    ),
  );

export const customEmojiSource = (circle: ViewCircle | undefined) =>
  ({
    kind: "workspace",
    orgId: circle?.hostOrganizationId,
    name: circle?.hostWorkspaceName ?? "",
    logoSrc: circle?.hostWorkspaceLogoUrl ?? undefined,
  }) satisfies CustomEmojiSource;

export interface VideoAssetOptions {
  readonly video: ViewVideoResource;
  readonly backendUrl: string;
}

export const videoAssetData = ({ video, backendUrl }: VideoAssetOptions) =>
  ({
    status: PLAYBACK_STATUSES[video.status],
    playbackId: video.playbackId,
    aspectRatio: video.aspectRatio ?? null,
    durationMs: video.durationMs ?? null,
    transcriptStatus: "None",
    posterUrl: resolveNullableBackendUrl(backendUrl, video.posterUrl),
    blurhash: null,
  }) satisfies VideoAssetData;

export const videoPlayback = (video: ViewVideoResource) =>
  ({
    status: PLAYBACK_STATUSES[video.status],
    playbackId: video.playbackId,
    tokens: video.tokens,
    expiresAt: video.expiresAt,
    durationMs: video.durationMs ?? null,
    aspectRatio: video.aspectRatio ?? null,
  }) satisfies VideoPlayback;

export interface VideoPosterOptions {
  readonly video: ViewVideoResource | undefined;
  readonly file: ViewFileResource | undefined;
  readonly backendUrl: string;
}

export const videoPosterSources = ({ video, file, backendUrl }: VideoPosterOptions) =>
  Array.map(Array.filter([video?.posterUrl, file?.thumbnailUrl], Predicate.isString), (url) =>
    resolveBackendUrl(backendUrl, url),
  );

export interface MomentPathOptions {
  readonly resources: ViewResources;
  readonly assetId: string;
  readonly timeMs: number;
}

export const momentPath = ({ resources, assetId, timeMs }: MomentPathOptions) =>
  pipe(
    Record.get(resources.quotes, connectViewQuoteKey({ kind: "video", id: assetId, timeMs })),
    Option.filter((quote): quote is VisibleQuote => quote.visible),
    Option.map(({ viewerPath }) => viewerPath),
    Option.orElse(() =>
      Option.map(Record.get(resources.videos, assetId), ({ viewerPath }) => viewerPath),
    ),
    Option.filter((viewerPath) => viewerPath !== ""),
  );

export const textReactionGroup = ({ key, anchor, reactions }: ViewTextReactionGroup) =>
  ({
    key,
    anchor,
    rows: Array.map(
      Array.filter(reactions, ({ count }) => count > 0),
      ({ emoji, count }) => ({
        emoji,
        actors: Array.makeBy(count, (index) => ({
          id: `${key}:${emoji}:${index}`,
          anchorKeys: [key],
          hasWholeReaction: false,
        })),
        myReactionId: null,
      }),
    ),
  }) satisfies TextReactionMarkerGroup;

const withSearch = (url: string, search: Record.ReadonlyRecord<string, string>) => {
  const target = new URL(url, RELATIVE_URL_BASE);

  target.search = new URLSearchParams(search).toString();
  return target.origin === RELATIVE_URL_BASE
    ? `${target.pathname}${target.search}${target.hash}`
    : target.href;
};

export interface AssetVariantOptions {
  readonly url: string;
  readonly width: number;
  readonly format: ImageVariantFormat;
}

export const assetVariantUrl = ({ url, width, format }: AssetVariantOptions) =>
  withSearch(url, { w: String(width), f: format });

export const assetInlineUrl = (url: string) => withSearch(url, {});

export const assetDownloadUrl = (url: string) => withSearch(url, { download: "1" });
