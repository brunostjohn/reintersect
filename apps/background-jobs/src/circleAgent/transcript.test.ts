import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { loadCircleAgentThread } from "./transcript";

const ARRIVED_AT = new Date("2026-10-12T09:00:00.000Z");

const SAID_AT = new Date("2026-10-05T14:00:00.000Z");

const REPLIED_AT = new Date("2026-10-12T09:05:00.000Z");

describe("loadCircleAgentThread", () => {
  it.effect(
    "dates a reply moved in from a DM by when it was said and others by when they were sent",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: "thread-moved-root",
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            authorId: BRUNO_MEMBER_ID,
            content: textDocument("Who owns the rollback?"),
            createdAt: ARRIVED_AT,
            saidAt: SAID_AT,
          },
        });
        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: "thread-native-child",
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            authorId: FABIA_MEMBER_ID,
            repliesToId: "thread-moved-root",
            content: textDocument("I do"),
            createdAt: REPLIED_AT,
          },
        });

        const thread = yield* loadCircleAgentThread({
          organizationId: REINTERSECT_ORG_ID,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          threadRootId: "thread-moved-root",
          sourceReplyId: null,
          circleWhere: { orgId: REINTERSECT_ORG_ID },
        });

        expect(
          Option.map(thread, ({ replies }) =>
            Array.map(replies, ({ text, createdAt }) => ({ text, createdAt })),
          ),
        ).toStrictEqual(
          Option.some([
            { text: "Who owns the rollback?", createdAt: SAID_AT },
            { text: "I do", createdAt: REPLIED_AT },
          ]),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "carries the hint Reintersect surfaced under a thread reply as its own note",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.teamMessageBoardPostComment.createMany({
          data: [
            {
              id: "thread-hinted-root",
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              authorId: BRUNO_MEMBER_ID,
              content: textDocument("Kicking off the rollback plan"),
              createdAt: ARRIVED_AT,
            },
            {
              id: "thread-hinted-child",
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              authorId: FABIA_MEMBER_ID,
              repliesToId: "thread-hinted-root",
              content: textDocument("Who owns the rollback?"),
              createdAt: REPLIED_AT,
            },
          ],
        });
        yield* db.postReplyHint.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            replyId: "thread-hinted-child",
            status: "answered",
            answer: "Fabia owns the rollback.",
            citations: [],
            promptVersion: "test",
            modelId: "test",
          },
        });

        const thread = yield* loadCircleAgentThread({
          organizationId: REINTERSECT_ORG_ID,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          threadRootId: "thread-hinted-root",
          sourceReplyId: null,
          circleWhere: { orgId: REINTERSECT_ORG_ID },
        });

        expect(
          Option.map(thread, ({ replies }) => Array.map(replies, ({ surfaced }) => surfaced)),
        ).toStrictEqual(
          Option.some([
            [],
            [
              `Reintersect's hint under this message, not the author's words: "Fabia owns the rollback."`,
            ],
          ]),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
