import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { ConfigProvider, Effect, Layer } from "effect";
import { loadCollabPresence } from "./collabPresence";

interface StoredUser {
  readonly name: string;
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly image: string | null;
}

const withUser = (user: StoredUser | null) =>
  Effect.provide(
    Layer.succeed(PrismaService, { user: { findUnique: () => Effect.succeed(user) } } as never),
  );

const onStage = (stage: string) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["APP_STAGE", stage]])));

const ADA = { name: "Ada Lovelace", firstName: null, lastName: null, image: null };

describe("loadCollabPresence", () => {
  it.effect("names the caret from the member's own record", () =>
    Effect.gen(function* () {
      expect(yield* loadCollabPresence("user-ada")).toEqual({
        name: "Ada Lovelace",
        avatarUrl: null,
      });
    }).pipe(withUser(ADA), onStage("production")),
  );

  it.effect("serves a stored avatar key from this stage's asset origin", () =>
    Effect.gen(function* () {
      expect(yield* loadCollabPresence("user-ada")).toEqual({
        name: "Ada Lovelace",
        avatarUrl: "https://apollo.cdn.reintersect.com/avatars/ada.webp",
      });
    }).pipe(withUser({ ...ADA, image: "avatars/ada.webp" }), onStage("production")),
  );

  it.effect("keeps an avatar already on our asset origin and drops any other origin", () =>
    Effect.gen(function* () {
      const onOrigin = yield* loadCollabPresence("user-ada").pipe(
        withUser({ ...ADA, image: "https://apollo.cdn.reintersect.com/avatars/ada.webp" }),
      );
      const elsewhere = yield* loadCollabPresence("user-ada").pipe(
        withUser({ ...ADA, image: "https://lh3.googleusercontent.com/ada" }),
      );

      expect(onOrigin.avatarUrl).toBe("https://apollo.cdn.reintersect.com/avatars/ada.webp");
      expect(elsewhere.avatarUrl).toBeNull();
    }).pipe(onStage("production")),
  );
});
