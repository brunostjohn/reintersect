import type { StoryRunMessageRow } from "#queries/stories";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Order } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runZQL,
  seedCircleVoiceMemo,
  seedPrivateVoiceCircle,
} from "#__test__/index";
import { storyQueries } from "#queries/stories";

const memoIdsOf = (rows: ReadonlyArray<StoryRunMessageRow>) =>
  Array.sort(
    Array.flatMap(rows, ({ voiceMemos }) => Array.map(voiceMemos, ({ id }) => id)),
    Order.string,
  );

describe("stories.runMessages", () => {
  it.effect(
    "carries each quoted message's voice memo with its speakers",
    Effect.fn(
      function* () {
        const { memoId, commentId } = yield* seedCircleVoiceMemo({});

        const [message] = yield* runZQL(
          storyQueries.runMessages.fn({ args: { messageIds: [commentId] }, ctx: FABIA_CTX }),
        );

        expect(message?.id).toBe(commentId);
        expect(message?.voiceMemos.map(({ id }) => id)).toStrictEqual([memoId]);
        expect(message?.voiceMemos[0]?.speakers.map(({ index }) => index)).toStrictEqual([0, 1]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns memos only for the messages the caller can read",
    Effect.fn(
      function* () {
        const teamId = yield* seedPrivateVoiceCircle;
        const open = yield* seedCircleVoiceMemo({});
        const hidden = yield* seedCircleVoiceMemo({ teamId });
        const messageIds = [open.commentId, hidden.commentId];

        const forBruno = yield* runZQL(
          storyQueries.runMessages.fn({ args: { messageIds }, ctx: BRUNO_CTX }),
        );
        const forFabia = yield* runZQL(
          storyQueries.runMessages.fn({ args: { messageIds }, ctx: FABIA_CTX }),
        );

        expect(memoIdsOf(forBruno)).toStrictEqual(
          Array.sort([open.memoId, hidden.memoId], Order.string),
        );
        expect(forFabia.map(({ id }) => id)).toStrictEqual([open.commentId]);
        expect(memoIdsOf(forFabia)).toStrictEqual([open.memoId]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
