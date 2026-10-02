import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PENDING_CHOICE_CONVERSATION_ID } from "@reintersect/database/agentFixtures";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import {
  advanceConversationCursor,
  getConversationCursor,
  rewindConversationCursor,
} from "./cursor";

const events = Effect.flatMap(PrismaService, (db) =>
  db.memberAgentConversationEvent.findMany({
    where: { conversationId: PENDING_CHOICE_CONVERSATION_ID },
    orderBy: { sortPath: "asc" },
    select: { id: true, sortPath: true, parentId: true },
  }),
);

const cursorSortPath = getConversationCursor(PENDING_CHOICE_CONVERSATION_ID).pipe(
  Effect.map(Option.map((cursor) => cursor.lastExtractedSortPath)),
);

describe("rewindConversationCursor", () => {
  it.effect(
    "moves the cursor to the event before the edited one, and clears it before the first",
    () =>
      Effect.gen(function* () {
        const rows = (yield* events).filter(({ parentId }) => parentId === null);
        const [first] = rows;
        const beforeLast = rows.at(-2);
        const last = rows.at(-1);

        if (first === undefined || beforeLast === undefined || last === undefined) {
          throw new Error("the fixture conversation needs at least two events");
        }

        yield* advanceConversationCursor({
          conversationId: PENDING_CHOICE_CONVERSATION_ID,
          expectedSortPath: null,
          extractedAt: new Date("2026-09-15T10:00:00.000Z"),
          next: {
            eventId: last.id,
            extractionVersion: "test",
            sortPath: last.sortPath,
            windowHash: "hash",
          },
        });

        expect(
          yield* rewindConversationCursor({
            beforeSortPath: last.sortPath,
            conversationId: PENDING_CHOICE_CONVERSATION_ID,
          }),
        ).toBe(true);
        expect(yield* cursorSortPath).toStrictEqual(Option.some(beforeLast.sortPath));

        expect(
          yield* rewindConversationCursor({
            beforeSortPath: first.sortPath,
            conversationId: PENDING_CHOICE_CONVERSATION_ID,
          }),
        ).toBe(true);
        expect(yield* cursorSortPath).toStrictEqual(Option.none());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "rewinds onto the previous root event, never onto a segment child under it",
    () =>
      Effect.gen(function* () {
        const rows = yield* events;
        const lastRoot = rows.filter(({ parentId }) => parentId === null).at(-1);
        const lastEvent = rows.at(-1);

        if (lastRoot === undefined || lastEvent === undefined) {
          throw new Error("the fixture conversation needs a root event");
        }

        const beforeSortPath = `${lastEvent.sortPath}z`;

        yield* advanceConversationCursor({
          conversationId: PENDING_CHOICE_CONVERSATION_ID,
          expectedSortPath: null,
          extractedAt: new Date("2026-09-15T10:00:00.000Z"),
          next: {
            eventId: lastEvent.id,
            extractionVersion: "test",
            sortPath: beforeSortPath,
            windowHash: "hash",
          },
        });
        yield* rewindConversationCursor({
          beforeSortPath,
          conversationId: PENDING_CHOICE_CONVERSATION_ID,
        });

        expect(lastEvent.parentId).not.toBeNull();
        expect(yield* cursorSortPath).toStrictEqual(Option.some(lastRoot.sortPath));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
