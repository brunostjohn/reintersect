import type { MemoryCodingSession } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option } from "effect";
import { IMMEDIATE_RESCHEDULE_MS, NOTHING_EXTRACTED } from "#memory/conversationExtraction";
import { withMemoryExtractionLock } from "#memory/extractionLock";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { localDateFor } from "#memory/observedOn";
import { OPENROUTER_ROUTE } from "#memory/route";
import { runMemoryExtraction } from "#memory/runExtraction";
import { MemoryScheduling } from "#memory/scheduling";
import { MEMORY_PRIOR_TAIL_EVENTS, MEMORY_WINDOW_MAX_EVENTS } from "#memory/watermark";
import { advanceCodingSessionCursor } from "./cursor";
import { buildCodingSessionMemorySource } from "./source";
import { CODING_SESSION_EVENT_SELECT, CODING_SESSION_SELECT } from "./types";

const extractCodingSessionWindow = Effect.fn("memory.extractCodingSessionWindow")(function* (
  session: MemoryCodingSession,
) {
  const db = yield* PrismaService;
  const memoryScheduling = yield* MemoryScheduling;

  const events = yield* db.agentCodingSessionEvent.findMany({
    where: { sessionId: session.id, seq: { gt: session.extractedThroughSeq } },
    orderBy: { seq: "asc" },
    take: MEMORY_WINDOW_MAX_EVENTS,
    select: CODING_SESSION_EVENT_SELECT,
  });

  if (Array.isEmptyReadonlyArray(events)) return NOTHING_EXTRACTED;

  const priorEvents = yield* db.agentCodingSessionEvent
    .findMany({
      where: { sessionId: session.id, seq: { lte: session.extractedThroughSeq } },
      orderBy: { seq: "desc" },
      take: MEMORY_PRIOR_TAIL_EVENTS,
      select: CODING_SESSION_EVENT_SELECT,
    })
    .pipe(Effect.map(Array.reverse));
  const now = new Date(yield* Clock.currentTimeMillis);
  const built = yield* buildCodingSessionMemorySource({
    currentDate: localDateFor(now, session.member.timeZone ?? undefined),
    events,
    priorEvents,
    session,
  });
  const advanceCursor = advanceCodingSessionCursor({
    expectedSeq: session.extractedThroughSeq,
    nextSeq: built.advanceToSeq,
    sessionId: session.id,
  });
  const eventsRemain = built.truncated || events.length === MEMORY_WINDOW_MAX_EVENTS;

  if (Array.isEmptyReadonlyArray(built.source.newMessages)) {
    yield* advanceCursor;

    return NOTHING_EXTRACTED;
  }

  const counters = yield* runMemoryExtraction({
    advanceCursor,
    analytics: {
      codingConversation: true,
      insertId: `memory-extracted-coding_session-${session.id}-${built.advanceToSeq}`,
      sourceKind: "codingSession",
      toolEvidenceChars: built.evidenceChars,
      toolEvidenceParts: built.evidenceParts,
      trigger: "coding_session",
      windowTruncated: built.truncated,
    },
    now,
    organizationId: session.organizationId,
    owner: Option.some(built.owner),
    route: OPENROUTER_ROUTE,
    source: built.source,
  });

  yield* memoryScheduling
    .scheduleCodingSessionExtraction({
      delayMs: IMMEDIATE_RESCHEDULE_MS,
      organizationId: session.organizationId,
      sessionId: session.id,
    })
    .pipe(Effect.when(() => eventsRemain));

  return { counters };
});

interface ExtractCodingSessionMemoriesOptions {
  readonly organizationId: string;
  readonly sessionId: string;
}

const extractLockedCodingSession = Effect.fn("memory.codingSessionExtraction.locked")(function* ({
  organizationId,
  sessionId,
}: ExtractCodingSessionMemoriesOptions) {
  const db = yield* PrismaService;

  const found = yield* db.agentCodingSession
    .findFirst({ where: { id: sessionId, organizationId }, select: CODING_SESSION_SELECT })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found)) return NOTHING_EXTRACTED;

  const session = found.value;
  const enabled = yield* memoryEnabled({ organizationId, userId: session.member.userId });

  if (!enabled) {
    yield* logMemoryOff({ job: "extract-coding-session-memories", organizationId });

    return NOTHING_EXTRACTED;
  }

  return yield* extractCodingSessionWindow(session);
});

export const extractCodingSessionMemoriesOnce = Effect.fn("memory.codingSessionExtraction.once")(
  function* ({ organizationId, sessionId }: ExtractCodingSessionMemoriesOptions) {
    const memoryScheduling = yield* MemoryScheduling;

    return yield* withMemoryExtractionLock({
      key: `agent-memory::extract::coding-session::${sessionId}`,
      onBusy: memoryScheduling
        .scheduleCodingSessionExtraction({ organizationId, sessionId })
        .pipe(Effect.as(NOTHING_EXTRACTED)),
      run: extractLockedCodingSession({ organizationId, sessionId }),
    });
  },
);
