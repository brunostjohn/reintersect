import { describe, expect, it } from "@effect/vitest";
import { AUSTIN_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { conversationSourceKey, STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { ASSIGN_TEST_TIMEOUT } from "#stories/assign/testFixtures";
import {
  IMPORTED_PERSON_NAME,
  PERSON_LINE,
  seedImportedAuthors,
  seedImportedThread,
} from "#stories/units/authorTestFixtures";
import { loadMessageCandidates } from "./messages.ts";

const IMPORTED_AT = new Date("2026-08-12T09:00:00.000Z");

const MEMBER_LINE = "Austin will move the deploy alerts to the new channel.";

describe("loadMessageCandidates", () => {
  it.effect(
    "names imported people in message evidence and leaves imported bots out",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const authors = yield* seedImportedAuthors;
        const postId = yield* seedImportedThread({ ...authors, at: IMPORTED_AT });

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: `${postId}-member`,
            postId,
            authorId: AUSTIN_MEMBER_ID,
            content: textDocument(MEMBER_LINE),
            createdAt: new Date(IMPORTED_AT.getTime() + 10 * 60_000),
          },
        });

        const candidates = yield* loadMessageCandidates({
          organizationId: REINTERSECT_ORG_ID,
          sources: [
            {
              storyId: "imported-story",
              kind: "conversation",
              sourceKey: conversationSourceKey(postId),
              state: "active",
              gateKey: STORY_UNGATED_KEY,
              postId,
              callId: null,
              decisionId: null,
              agentConversationId: null,
              codingSessionId: null,
              dmFirstMessageId: null,
              createdAt: IMPORTED_AT,
              stateChangedAt: null,
              gate: null,
            },
          ],
          since: Option.none(),
        });
        const drafts = Array.map(candidates, ({ draft }) => ({
          excerpt: draft.excerpt,
          authorMemberId: draft.authorMemberId,
          authorName: draft.authorName,
        }));

        expect(drafts).toHaveLength(2);
        expect(drafts).toContainEqual({
          excerpt: PERSON_LINE,
          authorMemberId: null,
          authorName: IMPORTED_PERSON_NAME,
        });
        expect(drafts).toContainEqual({
          excerpt: MEMBER_LINE,
          authorMemberId: AUSTIN_MEMBER_ID,
          authorName: undefined,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );
});
