import type { StoryFileOwners } from "./storyFileOwners";
import { describe, expect, it } from "@effect/vitest";
import { RedisTestLayer } from "@reintersect/effect/test";
import { Effect, Ref } from "effect";
import { cachedStoryFileOwners } from "./storyFilesCache";

const OWNERS: StoryFileOwners = {
  "file-1": [{ _tag: "body" }],
  "file-2": [{ _tag: "message", id: "message-1" }],
};

describe("cachedStoryFileOwners", () => {
  it.effect("works out a shared story's files once per link and token, then reuses them", () =>
    Effect.gen(function* () {
      const computed = yield* Ref.make(0);

      const compute = Effect.as(
        Ref.update(computed, (count) => count + 1),
        OWNERS,
      );
      const first = yield* cachedStoryFileOwners({
        publicLinkId: "link-1",
        token: "token-1",
        compute,
      });
      const again = yield* cachedStoryFileOwners({
        publicLinkId: "link-1",
        token: "token-1",
        compute,
      });
      const rotated = yield* cachedStoryFileOwners({
        publicLinkId: "link-1",
        token: "token-2",
        compute,
      });

      expect(first).toStrictEqual(OWNERS);
      expect(again).toStrictEqual(OWNERS);
      expect(rotated).toStrictEqual(OWNERS);
      expect(yield* Ref.get(computed)).toBe(2);
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
