import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";

interface AdvanceCodingSessionCursorOptions {
  readonly expectedSeq: number;
  readonly nextSeq: number;
  readonly sessionId: string;
}

export const advanceCodingSessionCursor = Effect.fn("memory.codingSession.advanceCursor")(
  function* ({ expectedSeq, nextSeq, sessionId }: AdvanceCodingSessionCursorOptions) {
    const db = yield* PrismaService;

    const { count } = yield* db.agentCodingSession.updateMany({
      where: { id: sessionId, extractedThroughSeq: expectedSeq },
      data: { extractedThroughSeq: nextSeq },
    });

    yield* Effect.logInfo("Another run already advanced the coding session memory cursor", {
      expectedSeq,
      sessionId,
    }).pipe(Effect.when(() => count === 0));
  },
);
