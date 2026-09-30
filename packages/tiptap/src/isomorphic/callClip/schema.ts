import { parseLinkUrl } from "@reintersect/effect/links";
import {
  CALL_RECAP_MESSAGE_ID_MAX_LENGTH,
  CallSummaryTargetSchema,
  callRecapLocation,
  parsePublicRecapUrl,
} from "@reintersect/effect/schema/externalReferences";
import { Option, Schema } from "effect";
import { TextAnchorSchema } from "#isomorphic/anchor/index.ts";
import { CALL_QUOTE_MAX_SEGMENT_SPAN } from "#isomorphic/quote/attrs.ts";

export const CALL_CLIP_ATTRIBUTE = "data-rei-call-clip";

export const CALL_CLIP_TEXT_MAX_LENGTH = 20_000;

export const CALL_CLIP_TITLE_MAX_LENGTH = 512;

const Seq = Schema.Int.pipe(Schema.nonNegative());

const MessageId = Schema.NonEmptyTrimmedString.pipe(
  Schema.maxLength(CALL_RECAP_MESSAGE_ID_MAX_LENGTH),
);

const isShareUrl = (url: string) =>
  Option.exists(
    parseLinkUrl(url),
    ({ origin }) => parsePublicRecapUrl(url, { extraOrigins: [origin] }) !== undefined,
  );

export const CallClipAnchorSchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("segment"), seq: Seq }),
  Schema.Struct({ kind: Schema.Literal("message"), messageId: MessageId }),
  Schema.Struct({ kind: Schema.Literal("summary"), target: CallSummaryTargetSchema }),
);

export const CallClipTurnSchema = Schema.Struct({
  name: Schema.NonEmptyTrimmedString,
  text: Schema.NonEmptyTrimmedString,
});

export const CallClipTranscriptSchema = Schema.TaggedStruct("transcript", {
  fromSeq: Seq,
  toSeq: Seq,
  startMs: Seq,
  spokenAt: Schema.NullOr(Schema.Int.pipe(Schema.positive())),
  turns: Schema.NonEmptyArray(CallClipTurnSchema),
}).pipe(
  Schema.filter(
    ({ fromSeq, toSeq }) => toSeq >= fromSeq && toSeq - fromSeq <= CALL_QUOTE_MAX_SEGMENT_SPAN,
  ),
);

export const CallClipChatSchema = Schema.TaggedStruct("chat", {
  messageId: MessageId,
  authorName: Schema.NonEmptyTrimmedString,
  sentAt: Schema.Int.pipe(Schema.positive()),
  anchor: TextAnchorSchema,
});

export const CallClipSummarySchema = Schema.TaggedStruct("summary", {
  target: CallSummaryTargetSchema,
  lines: Schema.NonEmptyArray(Schema.NonEmptyTrimmedString),
});

export const CallClipTextSchema = Schema.TaggedStruct("text", {
  anchor: Schema.NullOr(CallClipAnchorSchema),
});

export const CallClipBodySchema = Schema.Union(
  CallClipTranscriptSchema,
  CallClipChatSchema,
  CallClipSummarySchema,
  CallClipTextSchema,
);

export const CallClipSourceSchema = Schema.Union(
  Schema.TaggedStruct("app", {
    url: Schema.String.pipe(Schema.filter((url) => callRecapLocation(url) !== undefined)),
  }),
  Schema.TaggedStruct("share", { url: Schema.String.pipe(Schema.filter(isShareUrl)) }),
);

export const CallClipSchema = Schema.Struct({
  source: CallClipSourceSchema,
  title: Schema.NonEmptyTrimmedString.pipe(Schema.maxLength(CALL_CLIP_TITLE_MAX_LENGTH)),
  body: CallClipBodySchema,
  text: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(CALL_CLIP_TEXT_MAX_LENGTH)),
});

export type CallClipAnchor = typeof CallClipAnchorSchema.Type;
export type CallClipTurn = typeof CallClipTurnSchema.Type;
export type CallClipBody = typeof CallClipBodySchema.Type;
export type CallClipSource = typeof CallClipSourceSchema.Type;
export type CallClip = typeof CallClipSchema.Type;

export const decodeCallClip = Schema.decodeUnknownOption(Schema.parseJson(CallClipSchema));

export const encodeCallClip = Schema.encodeSync(Schema.parseJson(CallClipSchema));
