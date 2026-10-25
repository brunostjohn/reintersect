import type { DerivableUpload, DerivedParts } from "#assets/types";
import type { MemoTranscriptLine } from "#voiceMemos/types";
import { PrismaService } from "@reintersect/database";
import { formatClock, renderTranscriptLine, VoiceMemoSummarySchema } from "@reintersect/voice";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { makePart } from "#assets/derivedPart";
import { EMPTY_PARTS, PENDING_PARTS } from "#assets/derivedParts";
import { capParts, EXTRACTED_TEXT_MAX_BYTES, utf8ByteLength, utf8Prefix } from "#assets/textCap";
import { SEGMENT_TEXT_MAX_BYTES } from "#assets/videoDerivation";
import { MEMO_SEGMENT_SELECT, memoTranscriptLines } from "#voiceMemos/speakers";

const PART_SPAN_MS = 60_000;

const SEGMENT_TAKE = 2000;

const VOICE_MEMO_CAPTION = "Voice memo";

const encoder = new TextEncoder();

interface TranscriptPart {
  readonly startMs: number;
  readonly endMs: number;
  readonly lines: ReadonlyArray<string>;
  readonly bytes: number;
}

const openPart = (line: MemoTranscriptLine): TranscriptPart => {
  const text = renderTranscriptLine(line);

  return { startMs: line.startMs, endMs: line.endMs, lines: [text], bytes: utf8ByteLength(text) };
};

const extendPart = (part: TranscriptPart, line: MemoTranscriptLine) => {
  const text = renderTranscriptLine(line);
  const bytes = part.bytes + 1 + utf8ByteLength(text);
  const endMs = Math.max(part.endMs, line.endMs);

  return endMs - part.startMs <= PART_SPAN_MS && bytes <= SEGMENT_TEXT_MAX_BYTES
    ? Option.some({ ...part, endMs, bytes, lines: Array.append(part.lines, text) })
    : Option.none();
};

const packParts = (lines: ReadonlyArray<MemoTranscriptLine>) =>
  Array.reduce(lines, Array.empty<TranscriptPart>(), (parts, line) =>
    Option.match(Array.last(parts), {
      onNone: () => [openPart(line)],
      onSome: (part) =>
        Option.match(extendPart(part, line), {
          onNone: () => [...parts, openPart(line)],
          onSome: (extended) => [...Array.dropRight(parts, 1), extended],
        }),
    }),
  );

const voiceMemoParts = (lines: ReadonlyArray<MemoTranscriptLine>, caption: string) =>
  ({
    ...EMPTY_PARTS,
    caption,
    extractedText: utf8Prefix(
      encoder.encode(Array.join(Array.map(lines, renderTranscriptLine), "\n")),
      EXTRACTED_TEXT_MAX_BYTES,
    ),
    parts: capParts(
      Array.map(packParts(lines), ({ startMs, endMs, lines: partLines }, index) =>
        makePart({
          kind: "segment",
          index,
          label: formatClock(startMs),
          text: utf8Prefix(encoder.encode(Array.join(partLines, "\n")), SEGMENT_TEXT_MAX_BYTES),
          meta: { startMs, endMs },
        }),
      ),
    ),
  }) satisfies DerivedParts;

export const deriveVoiceMemoParts = Effect.fn("assets.deriveVoiceMemoParts")(function* (
  upload: DerivableUpload,
) {
  const db = yield* PrismaService;

  const memo = yield* db.voiceMemo
    .findUnique({
      where: { fileUploadId: upload.id },
      select: {
        status: true,
        summary: true,
        segments: { orderBy: { seq: "asc" }, select: MEMO_SEGMENT_SELECT, take: SEGMENT_TAKE },
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  return Option.map(memo, ({ status, summary, segments }): DerivedParts => {
    if (status === "pending" || status === "transcribing") return PENDING_PARTS;
    if (status === "failed") return { ...EMPTY_PARTS, caption: VOICE_MEMO_CAPTION };

    const caption = pipe(
      Schema.decodeUnknownOption(VoiceMemoSummarySchema)(summary),
      Option.map(({ headline }) => headline),
      Option.getOrElse(() => VOICE_MEMO_CAPTION),
    );

    return voiceMemoParts(memoTranscriptLines(segments), caption);
  });
});
