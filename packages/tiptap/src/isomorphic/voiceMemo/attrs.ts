import type { JSONContent } from "@tiptap/core";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { Schema } from "effect";

export const VOICE_MEMO = "voiceMemo";

export const VOICE_MEMO_MAX_DURATION_MS = 900_000;

export const VOICE_MEMO_MAX_PEAKS = 64;

export const VoiceMemoAttrsSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  durationMs: Schema.Int.pipe(Schema.between(0, VOICE_MEMO_MAX_DURATION_MS)),
  peaks: Schema.Array(Schema.Number.pipe(Schema.between(0, 1))).pipe(
    Schema.maxItems(VOICE_MEMO_MAX_PEAKS),
  ),
  mimeType: Schema.String.pipe(Schema.startsWith("audio/")),
  size: Schema.Int.pipe(Schema.nonNegative()),
});

export type VoiceMemoAttrs = typeof VoiceMemoAttrsSchema.Type;

export const voiceMemoAttrsOption = Schema.decodeUnknownOption(VoiceMemoAttrsSchema);

export const voiceMemoText = ({ durationMs }: Pick<VoiceMemoAttrs, "durationMs">) =>
  `Voice memo (${formatVideoTimestamp(durationMs)})`;

export const voiceMemoPendingMarker = ({
  id,
  durationMs,
}: Pick<VoiceMemoAttrs, "id" | "durationMs">) =>
  `[voice memo ${formatVideoTimestamp(durationMs)} asset:${id}, transcript pending]`;

export const voiceMemoHtmlAttributes = (attrs: Readonly<Record<string, unknown>>) => ({
  "data-type": VOICE_MEMO,
  "data-id": attrs.id,
  "data-duration-ms": attrs.durationMs,
  "data-peaks": JSON.stringify(attrs.peaks ?? []),
  "data-mime-type": attrs.mimeType,
  "data-size": attrs.size,
});

export const voiceMemoNode = (attrs: VoiceMemoAttrs): JSONContent => ({
  type: VOICE_MEMO,
  attrs: Schema.decodeUnknownSync(VoiceMemoAttrsSchema)(attrs),
});
