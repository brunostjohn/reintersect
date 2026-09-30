import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Option, Schema } from "effect";
import {
  agentCallTitle,
  CallNotFoundError,
  callLinesText,
  findReadableCall,
  loadTranscriptPage,
  transcriptStats,
} from "#ai/calls/index";
import { EntityId, ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";

const CALL_TRANSCRIPT_DEFAULT_LIMIT = 60;

const CALL_TRANSCRIPT_MAX_LIMIT = 150;

const SeqNumber = Schema.Int.pipe(Schema.greaterThanOrEqualTo(0));

export const ReadCallTranscript = Tool.make("ReadCallTranscript", {
  parameters: {
    callId: Schema.propertySignature(EntityId).annotations({
      description: "The call id from GetCalls, GetCall, or a SearchReintersect call result.",
    }),
    fromSeq: Schema.optional(SeqNumber).annotations({
      description:
        "Start at this transcript segment and read forward, such as 40 for [s40] or the nextFromSeq of the previous page. Leave it out to start at the beginning.",
    }),
    aroundSeq: Schema.optional(SeqNumber).annotations({
      description:
        "Centre the page on this segment instead, such as 57 to read around a summary item that cites [s57]. Takes precedence over fromSeq.",
    }),
    limit: Schema.optional(
      Schema.Int.pipe(Schema.between(1, CALL_TRANSCRIPT_MAX_LIMIT)),
    ).annotations({
      description: `How many segments to read, 1 to ${CALL_TRANSCRIPT_MAX_LIMIT}. Defaults to ${CALL_TRANSCRIPT_DEFAULT_LIMIT}.`,
    }),
  },
  description:
    "Read what was said on a call, as lines of Name (minutes:seconds into the call) [s12]: what they said. Page forward with nextFromSeq, or read around a segment a summary item cites. Quote only what these lines say, and cite the segment. To link a line, add ?segment=12 to the call's url from GetCall; the link opens the transcript at that line.",
  dependencies: [CurrentUser, PrismaService],
  success: Schema.Struct({
    text: Schema.String.annotations({ description: "The transcript page as markdown." }),
    nextFromSeq: Schema.optional(Schema.Number).annotations({
      description: "Pass this as fromSeq to read the next page. Absent on the last page.",
    }),
  }),
  failure: Schema.Union(CallNotFoundError, ToolExecutionFailedError),
})
  .annotate(Tool.Title, "Read Call Transcript")
  .annotate(InvocationStatus, {
    invoking: "Reading a call transcript",
    invoked: "Read a call transcript",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const ReadCallTranscriptLive = Effect.fn("ai.ReadCallTranscriptLive")(function* ({
  callId,
  fromSeq,
  aroundSeq,
  limit,
}: Tool.Parameters<typeof ReadCallTranscript>): EffectToolFn<typeof ReadCallTranscript> {
  const row = yield* findReadableCall(callId);

  const [title, stats, page] = yield* withSafeToolFailure(
    Effect.all([
      agentCallTitle(row),
      transcriptStats(row),
      loadTranscriptPage({
        call: row,
        fromSeq: Option.fromNullable(fromSeq),
        aroundSeq: Option.fromNullable(aroundSeq),
        limit: limit ?? CALL_TRANSCRIPT_DEFAULT_LIMIT,
      }),
    ]),
  );
  const range = Option.match(Option.all([stats.firstSeq, stats.lastSeq]), {
    onNone: () => "No transcript.",
    onSome: ([first, last]) => `${stats.segments} segments in all, s${first} to s${last}.`,
  });
  const earlier = Option.flatMap(Array.head(page.lines), ({ seq }) =>
    Option.filter(seq, (shownFirst) =>
      Option.exists(stats.firstSeq, (first) => shownFirst > first),
    ),
  );

  return {
    text: callLinesText({
      call: { id: row.id, title },
      label: "Transcript",
      lines: page.lines,
      empty: "No transcript lines in this range.",
      more: Option.some(
        [
          range,
          ...Option.toArray(
            Option.map(
              earlier,
              (shownFirst) =>
                `Earlier segments come before s${shownFirst}; read them with fromSeq ${Math.max(0, shownFirst - CALL_TRANSCRIPT_DEFAULT_LIMIT)}.`,
            ),
          ),
          ...Option.toArray(
            Option.map(page.nextFromSeq, (next) => `More follows; read it with fromSeq ${next}.`),
          ),
        ].join(" "),
      ),
    }),
    ...Option.match(page.nextFromSeq, {
      onNone: () => ({}),
      onSome: (nextFromSeq) => ({ nextFromSeq }),
    }),
  };
});
