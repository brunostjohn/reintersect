import { describe, expect, it } from "@effect/vitest";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer, Schema } from "effect";
import { ReintersectSearch } from "#services/reintersectSearch/index";
import { SearchReintersectLive } from "./searchReintersect";

const SUBJECT = {
  memberId: "member-1",
  orgId: "org-1",
  userId: "user-1",
};

describe("SearchReintersect", () => {
  it.effect("supplies the authenticated subject instead of accepting scope from the model", () => {
    const calls: unknown[] = [];
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      Layer.succeed(
        ReintersectSearch,
        ReintersectSearch.make({
          search: (options) =>
            Effect.sync(() => {
              calls.push(options);

              return { hasMore: false, results: [] };
            }),
        }),
      ),
    );

    return SearchReintersectLive({
      query: "launch plan",
      kinds: ["decision", "conversation"],
      circleIds: ["circle-1"],
      limit: 12,
    }).pipe(
      Effect.tap((page) =>
        Effect.sync(() => {
          expect(page).toEqual({ hasMore: false, results: [] });
          expect(calls).toEqual([
            {
              input: {
                query: "launch plan",
                kinds: ["decision", "conversation"],
                circleIds: ["circle-1"],
                limit: 12,
              },
              subject: SUBJECT,
            },
          ]);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("returns a safe tool failure when search decoding fails", () => {
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      Layer.succeed(
        ReintersectSearch,
        ReintersectSearch.make({
          search: () =>
            Schema.decodeUnknown(Schema.Literal("valid"))("malformed").pipe(
              Effect.as({ hasMore: false, results: [] }),
            ),
        }),
      ),
    );

    return Effect.gen(function* () {
      const exit = yield* SearchReintersectLive({ query: "launch plan" }).pipe(Effect.exit);

      expect(exit).toMatchObject({
        _tag: "Failure",
        cause: {
          _tag: "Fail",
          error: {
            _tag: "ToolExecutionFailedError",
            message: expect.stringContaining("internal Reintersect error"),
          },
        },
      });
    }).pipe(Effect.provide(layer));
  });
});
