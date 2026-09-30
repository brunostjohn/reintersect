import type { EmbedMessage, SocialEmbedTarget } from "./types";
import { embedIframeOrigin } from "@reintersect/effect/schema/embeds";
import { Match, Option, Schema } from "effect";

interface EmbedResizeOptions {
  readonly target: SocialEmbedTarget;
  readonly message: EmbedMessage;
  readonly frameWindow: unknown;
}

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

const XResizePayload = Schema.Union(XResizeMessage, Schema.parseJson(XResizeMessage));

const InstagramMeasurePayload = Schema.Union(
  InstagramMeasureMessage,
  Schema.parseJson(InstagramMeasureMessage),
);

const measuredHeightOf = (target: SocialEmbedTarget, data: unknown) =>
  Match.value(target).pipe(
    Match.tagsExhaustive({
      x: () =>
        Schema.decodeUnknownOption(XResizePayload)(data).pipe(
          Option.map((message) => message["twttr.embed"].params[0].height),
        ),
      instagram: () =>
        Schema.decodeUnknownOption(InstagramMeasurePayload)(data).pipe(
          Option.map((message) => message.details.height),
        ),
    }),
  );

export const embedResizeHeight = ({ target, message, frameWindow }: EmbedResizeOptions) =>
  message.origin === embedIframeOrigin(target) &&
  message.source !== null &&
  message.source === frameWindow
    ? Option.map(measuredHeightOf(target, message.data), Math.ceil)
    : Option.none();
