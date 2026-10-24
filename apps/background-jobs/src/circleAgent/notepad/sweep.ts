import { PrismaService } from "@reintersect/database";
import { NOTE_DONE_RETENTION } from "@reintersect/effect/schema";
import { Clock, Duration, Effect } from "effect";

export const sweepCircleAgentNotes = Effect.gen(function* () {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const expired = yield* db.circleAgentNote.deleteMany({
    where: { status: "active", expiresAt: { lte: new Date(now) } },
  });
  const retired = yield* db.circleAgentNote.deleteMany({
    where: {
      status: "done",
      doneAt: { lte: new Date(now - Duration.toMillis(NOTE_DONE_RETENTION)) },
    },
  });

  yield* Effect.annotateCurrentSpan({
    "circle_agent.notes_expired": expired.count,
    "circle_agent.notes_retired": retired.count,
  });
}).pipe(Effect.withSpan("circleAgent.notepad.sweep"));
