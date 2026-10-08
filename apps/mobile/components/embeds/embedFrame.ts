import type { EmbedTarget, IframeEmbedTarget } from "@reintersect/effect/schema/embeds";
import {
  embedAspectRatio,
  embedFamily,
  embedFixedHeight,
  embedIframeOrigin,
  embedPlayerUrl,
} from "@reintersect/effect/schema/embeds";
import { Match, Option, Schema } from "effect";

export const EMBED_BASE_URL = "https://app.reintersect.com/";

export const FRAME_LOADED_MESSAGE = "reintersect:embed-frame-loaded";

export const SOCIAL_ESTIMATED_HEIGHTS = { x: 420, instagram: 640 } as const;

export const SOCIAL_BORDER_CROP = { x: 2, instagram: 0 } as const;

const AUDIO_MIN_HEIGHT = 152;
const SPOTIFY_PHONE_HEIGHT = 80;
const APPLE_MUSIC_TRACK_PHONE_HEIGHT = 152;
const SPOTIFY_SINGLE_KINDS: ReadonlySet<string> = new Set(["track", "episode"]);

const phonePlayerHeight = (target: EmbedTarget) =>
  Match.value(target).pipe(
    Match.tag("spotify", ({ kind }) =>
      SPOTIFY_SINGLE_KINDS.has(kind) ? Option.some(SPOTIFY_PHONE_HEIGHT) : Option.none(),
    ),
    Match.tag("appleMusic", ({ kind, trackId }) =>
      kind === "song" || trackId !== null
        ? Option.some(APPLE_MUSIC_TRACK_PHONE_HEIGHT)
        : Option.none(),
    ),
    Match.orElse(() => Option.none<number>()),
  );

export const playerHeight = (target: EmbedTarget) =>
  Option.getOrElse(phonePlayerHeight(target), () => embedFixedHeight(target) ?? AUDIO_MIN_HEIGHT);

const FOLLOWS_APP_THEME: Readonly<Record<IframeEmbedTarget["_tag"], boolean>> = {
  youtube: false,
  loom: false,
  spotify: false,
  appleMusic: true,
  x: true,
  instagram: false,
};

const IFRAME_STYLE: Readonly<Record<IframeEmbedTarget["_tag"], string>> = {
  youtube: "inset:0;width:100%;height:100%",
  loom: "inset:0;width:100%;height:100%",
  spotify: "inset:0;width:100%;height:100%",
  appleMusic: "inset:0;width:100%;height:100%",
  x: "left:-1px;top:-1px;width:calc(100% + 2px);height:calc(100% + 2px)",
  instagram: "left:0;top:0;width:100%;height:100%;background:#fff",
};

const LANDSCAPE = 16 / 9;

export type SocialEmbedTarget = Extract<EmbedTarget, { readonly _tag: "x" | "instagram" }>;

export const isSocialTarget = (target: EmbedTarget): target is SocialEmbedTarget =>
  embedFamily(target) === "social";

export const embedFrameSize = (target: EmbedTarget, measured: number | null) => {
  if (embedFamily(target) === "video")
    return { aspectRatio: embedAspectRatio(target) ?? LANDSCAPE };
  if (!isSocialTarget(target)) return { height: playerHeight(target) };

  return {
    height: (measured ?? SOCIAL_ESTIMATED_HEIGHTS[target._tag]) - SOCIAL_BORDER_CROP[target._tag],
  };
};

interface EmbedHtmlOptions {
  readonly target: IframeEmbedTarget;
  readonly scheme: "light" | "dark";
}

export const embedHtml = ({ target, scheme }: EmbedHtmlOptions) => {
  const theme = FOLLOWS_APP_THEME[target._tag] ? scheme : "light";
  const src = embedPlayerUrl(target, { theme, autoplay: false });

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><style>html,body{margin:0;padding:0;height:100%;overflow:hidden;background:transparent;color-scheme:normal}iframe{position:absolute;border:0;display:block;${IFRAME_STYLE[target._tag]}}</style></head><body><iframe src="${src}" allow="autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write" allowfullscreen scrolling="no" referrerpolicy="strict-origin-when-cross-origin" onload="window.ReactNativeWebView.postMessage('${FRAME_LOADED_MESSAGE}')"></iframe><script>window.addEventListener("message",function(e){try{window.ReactNativeWebView.postMessage(JSON.stringify({origin:e.origin,data:e.data}))}catch(_){}});</script></body></html>`;
};

const MeasuredHeight = Schema.Number.pipe(Schema.finite(), Schema.positive());

const XResizeMessage = Schema.Struct({
  "twttr.embed": Schema.Struct({
    method: Schema.Literal("twttr.private.resize"),
    params: Schema.NonEmptyArray(Schema.Struct({ height: MeasuredHeight })),
  }),
});

const InstagramMeasureMessage = Schema.Struct({
  type: Schema.Literal("MEASURE"),
  details: Schema.Struct({ height: MeasuredHeight }),
});

const FrameMessage = Schema.parseJson(
  Schema.Struct({ origin: Schema.String, data: Schema.Unknown }),
);

const XPayload = Schema.Union(XResizeMessage, Schema.parseJson(XResizeMessage));

const InstagramPayload = Schema.Union(
  InstagramMeasureMessage,
  Schema.parseJson(InstagramMeasureMessage),
);

const measuredHeightOf = (target: SocialEmbedTarget, data: unknown) =>
  Match.value(target).pipe(
    Match.tagsExhaustive({
      x: () =>
        Option.map(
          Schema.decodeUnknownOption(XPayload)(data),
          (message) => message["twttr.embed"].params[0].height,
        ),
      instagram: () =>
        Option.map(
          Schema.decodeUnknownOption(InstagramPayload)(data),
          (message) => message.details.height,
        ),
    }),
  );

export const socialResizeHeight = (target: SocialEmbedTarget, raw: string) =>
  Schema.decodeUnknownOption(FrameMessage)(raw).pipe(
    Option.filter(({ origin }) => origin === embedIframeOrigin(target)),
    Option.flatMap(({ data }) => measuredHeightOf(target, data)),
    Option.map(Math.ceil),
  );
