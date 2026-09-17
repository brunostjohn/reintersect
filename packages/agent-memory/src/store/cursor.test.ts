import { describe, expect, it } from "@effect/vitest";
import { ALL_HANDS_DISCUSSION_POST_ID } from "@reintersect/database";
import { PENDING_CHOICE_CONVERSATION_ID } from "@reintersect/database/agentFixtures";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import {
  advanceConversationCursor,
  advancePostCursor,
  getConversationCursor,
  getPostCursor,
} from "./cursor";

const EXTRACTION_VERSION = "2026-09-14.1";

const FIRST_SORT_PATH = "01K4ZP7QW2N8C6V0R3XJ5M9TQD";
const SECOND_SORT_PATH = "01K4ZP7QW2N8C6V0R3XJ5M9TQE";

const EXTRACTED_AT = new Date("2026-09-14T09:00:00.000Z");

const advance = (expectedSortPath: string | null, sortPath: string) =>
  advanceConversationCursor({
    conversationId: PENDING_CHOICE_CONVERSATION_ID,
    expectedSortPath,
    extractedAt: EXTRACTED_AT,
    next: {
      eventId: `event-${sortPath}`,
      extractionVersion: EXTRACTION_VERSION,
      sortPath,
      windowHash: `hash-${sortPath}`,
    },
  });

describe("conversation cursors", () => {
  it.effect(
    "starts a cursor and moves it forward",
    () =>
      Effect.gen(function* () {
        expect(yield* getConversationCursor(PENDING_CHOICE_CONVERSATION_ID)).toStrictEqual(
          Option.none(),
        );

        yield* advance(null, FIRST_SORT_PATH);

        const started = yield* getConversationCursor(PENDING_CHOICE_CONVERSATION_ID);

        expect(Option.getOrThrow(started)).toMatchObject({
          lastExtractedAt: EXTRACTED_AT,
          lastExtractedSortPath: FIRST_SORT_PATH,
          lastWindowHash: `hash-${FIRST_SORT_PATH}`,
          extractionVersion: EXTRACTION_VERSION,
        });

        yield* advance(FIRST_SORT_PATH, SECOND_SORT_PATH);

        expect(
          Option.getOrThrow(yield* getConversationCursor(PENDING_CHOICE_CONVERSATION_ID)),
        ).toMatchObject({ lastExtractedSortPath: SECOND_SORT_PATH });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses to move a cursor another run already advanced",
    () =>
      Effect.gen(function* () {
        yield* advance(null, FIRST_SORT_PATH);
        yield* advance(FIRST_SORT_PATH, SECOND_SORT_PATH);

        const conflict = yield* Effect.flip(advance(FIRST_SORT_PATH, "01K4ZP7QW2N8C6V0R3XJ5M9TQF"));

        expect(conflict._tag).toBe("MemoryCursorConflictError");
        expect(
          Option.getOrThrow(yield* getConversationCursor(PENDING_CHOICE_CONVERSATION_ID)),
        ).toMatchObject({ lastExtractedSortPath: SECOND_SORT_PATH });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses to start a cursor that already exists",
    () =>
      Effect.gen(function* () {
        yield* advance(null, FIRST_SORT_PATH);

        const conflict = yield* Effect.flip(advance(null, SECOND_SORT_PATH));

        expect(conflict._tag).toBe("MemoryCursorConflictError");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

describe("post cursors", () => {
  it.effect(
    "starts a cursor and moves it forward",
    () =>
      Effect.gen(function* () {
        yield* advancePostCursor({
          expectedSortPath: null,
          extractedAt: EXTRACTED_AT,
          next: {
            eventId: "event-1",
            extractionVersion: EXTRACTION_VERSION,
            sortPath: FIRST_SORT_PATH,
            windowHash: "hash-1",
          },
          postId: ALL_HANDS_DISCUSSION_POST_ID,
        });

        expect(Option.getOrThrow(yield* getPostCursor(ALL_HANDS_DISCUSSION_POST_ID))).toMatchObject(
          { lastExtractedSortPath: FIRST_SORT_PATH },
        );

        const conflict = yield* Effect.flip(
          advancePostCursor({
            expectedSortPath: null,
            extractedAt: EXTRACTED_AT,
            next: {
              eventId: "event-2",
              extractionVersion: EXTRACTION_VERSION,
              sortPath: SECOND_SORT_PATH,
              windowHash: "hash-2",
            },
            postId: ALL_HANDS_DISCUSSION_POST_ID,
          }),
        );

        expect(conflict._tag).toBe("MemoryCursorConflictError");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
