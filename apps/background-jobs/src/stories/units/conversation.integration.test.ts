import { describe, expect, it } from "@effect/vitest";
import { REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { ASSIGN_TEST_TIMEOUT } from "#stories/assign/testFixtures";
import {
  BOT_LINE,
  PERSON_LINE,
  seedImportedAuthors,
  seedImportedThread,
} from "./authorTestFixtures.ts";
import { conversationUnits } from "./conversation.ts";

const IMPORTED_AT = new Date("2026-08-12T09:00:00.000Z");

describe("conversationUnits", () => {
  it.effect(
    "keeps imported people's messages in a conversation unit and leaves imported bots out",
    () =>
      Effect.gen(function* () {
        const authors = yield* seedImportedAuthors;
        const postId = yield* seedImportedThread({ ...authors, at: IMPORTED_AT });

        const units = yield* conversationUnits({
          organizationId: REINTERSECT_ORG_ID,
          ids: [postId],
        });
        const texts = Array.map(units, ({ text }) => text);

        expect(texts).toHaveLength(1);
        expect(texts[0]).toContain(PERSON_LINE);
        expect(texts[0]).not.toContain(BOT_LINE);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );
});
