import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { eventQueries } from "#queries/events";

const brunoCtx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const queryPage = (limit: number, start: { id: string; sortPath: string } | null) =>
  runZQL(
    eventQueries.conversationEvents.fn({
      args: { postId: ALL_HANDS_DISCUSSION_POST_ID, limit, dir: "forward", start },
      ctx: brunoCtx,
    }),
  );

describe("paginate start cursor", () => {
  it.effect(
    "resumes a sortPath-ordered page exclusively after the anchor row",
    () =>
      Effect.gen(function* () {
        const firstPage = yield* queryPage(5, null);
        expect(firstPage).toHaveLength(5);

        const anchor = firstPage[4];
        const secondPage = yield* queryPage(5, { id: anchor.id, sortPath: anchor.sortPath });

        expect(secondPage).toHaveLength(5);
        expect(secondPage.map(({ id }) => id)).not.toContain(anchor.id);
        for (const row of secondPage) {
          expect(row.sortPath > anchor.sortPath).toBe(true);
        }

        const contiguous = yield* queryPage(10, null);
        expect([...firstPage, ...secondPage].map(({ id }) => id)).toEqual(
          contiguous.map(({ id }) => id),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
