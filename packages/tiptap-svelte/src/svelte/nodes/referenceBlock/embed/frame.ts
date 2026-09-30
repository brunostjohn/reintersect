import type { ExternalReferenceDetails, WebReferenceDetails } from "@reintersect/effect/schema";
import type { EmbedTarget, IframeEmbedTarget } from "@reintersect/effect/schema/embeds";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { AudioEmbedTarget, SocialEmbedTarget, VideoEmbedTarget } from "./types";
import { embedAspectRatio, embedFamily, parseEmbedUrl } from "@reintersect/effect/schema/embeds";
import { Option, pipe } from "effect";

export const EMBED_IFRAME_ALLOW =
  "autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write";

export const EMBED_PORTRAIT_MAX_HEIGHT = 520;

export const EMBED_AUDIO_MIN_HEIGHT = 152;

export const SOCIAL_MEASURE_TIMEOUT_MS = 8000;

const DEFAULT_VIDEO_ASPECT = 16 / 9;
const MIN_VIDEO_ASPECT = 9 / 21;
const MAX_VIDEO_ASPECT = 21 / 9;

const BASE_SANDBOX = [
  "allow-scripts",
  "allow-same-origin",
  "allow-popups",
  "allow-popups-to-escape-sandbox",
  "allow-presentation",
];

const EMBED_SANDBOX_TOKENS: Readonly<Record<IframeEmbedTarget["_tag"], ReadonlyArray<string>>> = {
  youtube: BASE_SANDBOX,
  loom: BASE_SANDBOX,
  spotify: [...BASE_SANDBOX, "allow-storage-access-by-user-activation"],
  appleMusic: [...BASE_SANDBOX, "allow-forms", "allow-storage-access-by-user-activation"],
  x: BASE_SANDBOX,
  instagram: BASE_SANDBOX,
};

const EMBED_FOLLOWS_APP_THEME: Readonly<Record<IframeEmbedTarget["_tag"], boolean>> = {
  youtube: false,
  loom: false,
  spotify: false,
  appleMusic: true,
  x: true,
  instagram: false,
};

export const embedIframeSandbox = (target: IframeEmbedTarget) =>
  EMBED_SANDBOX_TOKENS[target._tag].join(" ");

export const embedFollowsAppTheme = (target: IframeEmbedTarget) =>
  EMBED_FOLLOWS_APP_THEME[target._tag];

export const isVideoEmbed = (target: EmbedTarget): target is VideoEmbedTarget =>
  embedFamily(target) === "video";

export const isAudioEmbed = (target: EmbedTarget): target is AudioEmbedTarget =>
  embedFamily(target) === "audio";

export const isSocialEmbed = (target: EmbedTarget): target is SocialEmbedTarget =>
  embedFamily(target) === "social";

export const webDetailsOf = (details: ExternalReferenceDetails | undefined) =>
  details?.provider === "web" ? details : undefined;

export const embedTargetOf = (
  attrs: ExternalReferenceAttrs,
  details: ExternalReferenceDetails | undefined,
) =>
  attrs.provider === "web"
    ? Option.orElse(parseEmbedUrl(attrs.url), () =>
        Option.flatMap(Option.fromNullable(details?.url), parseEmbedUrl),
      )
    : Option.none();

export const embedTitleOf = (
  attrs: ExternalReferenceAttrs,
  details: WebReferenceDetails | undefined,
) => {
  const crawled = details?.crawlStatus === "ready" ? details.title.trim() : "";

  return (crawled === details?.host ? "" : crawled) || attrs.title?.trim() || undefined;
};

export const embedVideoAspect = (target: EmbedTarget, details: WebReferenceDetails | undefined) =>
  pipe(
    Option.fromNullable(embedAspectRatio(target)),
    Option.orElse(() =>
      Option.fromNullable(details).pipe(
        Option.filter(({ crawlStatus }) => crawlStatus === "ready"),
        Option.flatMapNullable(({ image }) => image),
        Option.map(({ width, height }) => width / height),
      ),
    ),
    Option.map((ratio) => Math.min(MAX_VIDEO_ASPECT, Math.max(MIN_VIDEO_ASPECT, ratio))),
    Option.getOrElse(() => DEFAULT_VIDEO_ASPECT),
  );
