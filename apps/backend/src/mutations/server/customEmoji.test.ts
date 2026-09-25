import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { CustomEmojiNameSchema } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect, Option, Schema } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { customEmojiServerMutators } from "#mutations/server/customEmoji";

describe("[zero.server] customEmoji", () => {
  it.effect(
    "renames a workspace emoji and captures custom_emoji_renamed after commit",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const emoji = yield* db.customEmoji.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            addedByMemberId: BRUNO_MEMBER_ID,
            name: "parrot",
            activeName: "parrot",
            image: "emoji/parrot.png",
          },
        });

        const name = yield* Schema.decode(CustomEmojiNameSchema)("party-parrot");
        yield* runMutator(customEmojiServerMutators.rename, {
          args: { id: emoji.id, name },
          ctx: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID },
        });

        const renamed = yield* db.customEmoji
          .findUnique({ where: { id: emoji.id } })
          .pipe(Effect.andThen(Option.fromNullable));
        const captures = yield* posthog.getCapturedEvents;

        expect(renamed.activeName).toBe("party-parrot");
        expect(captures.map(({ event }) => event)).toEqual(["custom_emoji_renamed"]);
        expect(captures[0]?.properties).toMatchObject({
          custom_emoji_id: emoji.id,
          scope: "workspace",
        });
        expect(captures[0]?.properties).not.toHaveProperty("target_circle_id");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "removes a circle emoji and captures custom_emoji_removed with the circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const emoji = yield* db.customEmoji.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            teamId: FABIA_TEAM_ID,
            addedByMemberId: FABIA_MEMBER_ID,
            name: "fabia-wave",
            activeName: "fabia-wave",
            image: "emoji/fabia-wave.png",
          },
        });

        yield* runMutator(customEmojiServerMutators.remove, {
          args: { id: emoji.id },
          ctx: { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
        });

        const removed = yield* db.customEmoji
          .findUnique({ where: { id: emoji.id } })
          .pipe(Effect.andThen(Option.fromNullable));
        const captures = yield* posthog.getCapturedEvents;

        expect(removed.deletedAt).not.toBeNull();
        expect(removed.activeName).toBeNull();
        expect(captures.map(({ event }) => event)).toEqual(["custom_emoji_removed"]);
        expect(captures[0]?.properties).toMatchObject({
          custom_emoji_id: emoji.id,
          scope: "circle",
          target_circle_id: FABIA_TEAM_ID,
          circle_id: FABIA_TEAM_ID,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
