import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { vi } from "vitest";
import { makeTransformImageDatabase } from "./database";

describe("member banner and app stream transform stamps", () => {
  it.effect("loads originals and guards each stamp with the exact stored image key", () =>
    Effect.gen(function* () {
      const memberLoad = vi.fn(() =>
        Effect.succeed({ bannerImage: "member-1/profile-banner/original" }),
      );
      const streamLoad = vi.fn(() =>
        Effect.succeed({ avatarKey: "team-1/app-stream/stream-1/original.png" }),
      );
      const memberStamp = vi.fn(() => Effect.succeed({ count: 0 }));
      const streamStamp = vi.fn(() => Effect.succeed({ count: 0 }));
      const database = makeTransformImageDatabase({
        memberProfile: { findUnique: memberLoad, updateMany: memberStamp },
        appStream: { findUnique: streamLoad, updateMany: streamStamp },
      } as never);
      const banner = { _tag: "member-banner", id: "member-1" } as const;
      const stream = { _tag: "app-stream", id: "stream-1" } as const;
      const transformedAt = new Date(0);

      expect(yield* database.loadEntityImage(banner)).toEqual(
        Option.some("member-1/profile-banner/original"),
      );
      expect(yield* database.loadEntityImage(stream)).toEqual(
        Option.some("team-1/app-stream/stream-1/original.png"),
      );
      expect(
        yield* database.stampEntityImage({
          target: banner,
          expectedImage: "stale-banner",
          transformedAt,
        }),
      ).toBe(0);
      expect(
        yield* database.stampEntityImage({
          target: stream,
          expectedImage: "stale-avatar",
          transformedAt,
        }),
      ).toBe(0);

      expect(memberLoad).toHaveBeenCalledWith({
        where: { memberId: "member-1" },
        select: { bannerImage: true },
      });
      expect(streamLoad).toHaveBeenCalledWith({
        where: { id: "stream-1" },
        select: { avatarKey: true },
      });
      expect(memberStamp).toHaveBeenCalledWith({
        where: { memberId: "member-1", bannerImage: "stale-banner" },
        data: { bannerTransformedAt: transformedAt },
      });
      expect(streamStamp).toHaveBeenCalledWith({
        where: { id: "stream-1", avatarKey: "stale-avatar" },
        data: { avatarTransformedAt: transformedAt },
      });
    }),
  );
});
