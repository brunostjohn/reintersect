import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect } from "effect";
import { advanceCodingSessionCursor } from "./cursor";

const SESSION_ID = "coding-session-cursor-1";
const OBSERVED_AT = new Date("2026-09-16T09:12:00.000Z");

const testLayer = createAllDbsLayer({ seed: true });

const seedSession = (extractedThroughSeq: number) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.agentCodingSession.create({
      data: {
        id: SESSION_ID,
        organizationId: REINTERSECT_ORG_ID,
        memberId: BRUNO_MEMBER_ID,
        host: "claudeCode",
        hostSessionId: "host-session-cursor",
        extractedThroughSeq,
        lastEventAt: OBSERVED_AT,
      },
    });
  });

const readCursor = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.agentCodingSession.findUniqueOrThrow({
    where: { id: SESSION_ID },
    select: { extractedThroughSeq: true },
  });
});

describe("advanceCodingSessionCursor", { timeout: 60_000 }, () => {
  it.effect("moves the cursor when the expected sequence still holds", () =>
    Effect.gen(function* () {
      yield* seedSession(4);

      yield* advanceCodingSessionCursor({ expectedSeq: 4, nextSeq: 9, sessionId: SESSION_ID });

      expect(yield* readCursor).toStrictEqual({ extractedThroughSeq: 9 });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a cursor another run already moved exactly where it is", () =>
    Effect.gen(function* () {
      yield* seedSession(12);

      yield* advanceCodingSessionCursor({ expectedSeq: 4, nextSeq: 9, sessionId: SESSION_ID });

      expect(yield* readCursor).toStrictEqual({ extractedThroughSeq: 12 });
    }).pipe(Effect.provide(testLayer)),
  );
});
