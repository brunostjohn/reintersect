import type { AgentCallRow } from "./records";
import type { AgentCallLine } from "./types";
import { PrismaService } from "@reintersect/database";
import { agentDisplayNameForParticipant } from "@reintersect/effect/calls";
import { Array, Effect, HashMap, Option, pipe, String } from "effect";
import { promptContextValue } from "#ai/prompts/index";
import { readableCallChat } from "#calls/chatText";
import { callTimelineOriginMs } from "#jobs/meilisearch/callTranscriptDocuments";
import { safeText } from "#memory/callTurns";
import { numberedParticipants } from "./participants";
import { agentCallTranscriptVersion } from "./records";

const CALL_LINE_MAX_CHARS = 600;

const CALL_LINES_MAX_CHARS = 16_000;

const AGENT_SPEAKER = "Reintersect";

const UNKNOWN_SPEAKER = "Someone";

type LineCall = Pick<
  AgentCallRow,
  | "id"
  | "participants"
  | "transcriptVersion"
  | "summaryTranscriptVersion"
  | "createdAt"
  | "startedAt"
  | "timelineOriginMs"
>;

const speakerNames = (call: LineCall) =>
  HashMap.fromIterable(
    Array.map(
      numberedParticipants(call),
      (participant) =>
        [
          participant.id,
          participant.kind === "agent"
            ? AGENT_SPEAKER
            : promptContextValue(agentDisplayNameForParticipant(participant)),
        ] as const,
    ),
  );

const cleanLine = (text: string) =>
  pipe(safeText(text).replace(/\s+/g, " ").trim(), (clean) =>
    clean.length > CALL_LINE_MAX_CHARS ? `${clean.slice(0, CALL_LINE_MAX_CHARS - 1)}…` : clean,
  );

interface NamedLineOptions {
  readonly names: HashMap.HashMap<string, string>;
  readonly participantId: string;
  readonly offsetMs: number;
  readonly seq: Option.Option<number>;
  readonly text: string;
}

const namedLine = ({ names, participantId, offsetMs, seq, text }: NamedLineOptions) =>
  pipe(
    cleanLine(text),
    Option.liftPredicate(String.isNonEmpty),
    Option.map(
      (clean): AgentCallLine => ({
        name: Option.getOrElse(HashMap.get(names, participantId), () => UNKNOWN_SPEAKER),
        offsetMs: Math.max(0, offsetMs),
        seq,
        text: clean,
      }),
    ),
  );

const fitLines = (lines: ReadonlyArray<AgentCallLine>, budget: number) =>
  pipe(
    lines,
    Array.map((line) => line.text.length + line.name.length + 16),
    Array.scan(0, (total, size) => total + size),
    Array.drop(1),
    Array.takeWhile((total) => total <= budget),
    (fitting) => Array.take(lines, Math.max(1, fitting.length)),
  );

export const transcriptStats = Effect.fn("ai.calls.transcriptStats")(function* (call: LineCall) {
  const db = yield* PrismaService;

  const stats = yield* db.callTranscriptSegment.aggregate({
    where: { callId: call.id, transcriptVersion: agentCallTranscriptVersion(call) },
    _count: { _all: true },
    _min: { seq: true },
    _max: { seq: true },
  });

  return {
    segments: stats._count._all,
    firstSeq: Option.fromNullable(stats._min.seq),
    lastSeq: Option.fromNullable(stats._max.seq),
  };
});

export interface TranscriptPageOptions {
  readonly call: LineCall;
  readonly fromSeq: Option.Option<number>;
  readonly aroundSeq: Option.Option<number>;
  readonly limit: number;
}

export const loadTranscriptPage = Effect.fn("ai.calls.transcriptPage")(function* ({
  call,
  fromSeq,
  aroundSeq,
  limit,
}: TranscriptPageOptions) {
  const db = yield* PrismaService;

  const start = Option.orElse(
    Option.map(aroundSeq, (seq) => Math.max(0, seq - Math.floor(limit / 2))),
    () => fromSeq,
  );
  const segments = yield* db.callTranscriptSegment.findMany({
    where: {
      callId: call.id,
      transcriptVersion: agentCallTranscriptVersion(call),
      ...Option.match(start, { onNone: () => ({}), onSome: (seq) => ({ seq: { gte: seq } }) }),
    },
    orderBy: { seq: "asc" },
    take: limit + 1,
    select: { seq: true, participantId: true, startMs: true, text: true },
  });
  const names = speakerNames(call);
  const lines = Array.filterMap(Array.take(segments, limit), (segment) =>
    namedLine({
      names,
      participantId: segment.participantId,
      offsetMs: segment.startMs,
      seq: Option.some(segment.seq),
      text: segment.text,
    }),
  );
  const shown = fitLines(lines, CALL_LINES_MAX_CHARS);
  const lastShown = Option.flatMap(Array.last(shown), ({ seq }) => seq);
  const truncated = shown.length < lines.length || segments.length > limit;

  return {
    lines: shown,
    nextFromSeq: Option.filter(
      Option.map(lastShown, (seq) => seq + 1),
      () => truncated,
    ),
  };
});

export interface ChatPageOptions {
  readonly call: LineCall;
  readonly offset: number;
  readonly limit: number;
}

export const loadChatPage = Effect.fn("ai.calls.chatPage")(function* ({
  call,
  offset,
  limit,
}: ChatPageOptions) {
  const db = yield* PrismaService;

  const messages = yield* db.callChatMessage.findMany({
    where: { callId: call.id },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    skip: offset,
    take: limit + 1,
    select: { id: true, participantId: true, body: true, createdAt: true },
  });
  const candidates = Array.take(messages, limit);
  const readable = yield* readableCallChat(
    Array.map(candidates, (message, position) => ({ ...message, position })),
  );

  const names = speakerNames(call);
  const originMs = callTimelineOriginMs(call);
  const indexed = Array.filterMap(readable, (message) =>
    Option.map(
      namedLine({
        names,
        participantId: message.participantId,
        offsetMs: message.createdAt.getTime() - originMs,
        seq: Option.none(),
        text: message.text,
      }),
      (line) => ({ line, index: message.position }),
    ),
  );
  const shown = fitLines(
    Array.map(indexed, ({ line }) => line),
    CALL_LINES_MAX_CHARS,
  );
  const consumed = Option.match(Array.get(indexed, shown.length), {
    onNone: () => candidates.length,
    onSome: ({ index }) => index,
  });

  return {
    lines: shown,
    nextOffset: Option.filter(
      Option.some(offset + consumed),
      () => consumed < candidates.length || messages.length > limit,
    ),
  };
});
