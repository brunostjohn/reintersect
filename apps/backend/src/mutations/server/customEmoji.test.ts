import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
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
import { PosthogTest } from "@reintersect/effect/test/posthog";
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

  it.effect(
    "adds and removes a workspace emoji alias and captures both with the alias count",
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
        const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
        const firstName = yield* Schema.decode(CustomEmojiNameSchema)("birb");
        const secondName = yield* Schema.decode(CustomEmojiNameSchema)("party.parrot");

        yield* runMutator(customEmojiServerMutators.addAlias, {
          args: { id: emoji.id, aliasId: createId(), name: firstName },
          ctx,
        });
        yield* runMutator(customEmojiServerMutators.addAlias, {
          args: { id: emoji.id, aliasId: createId(), name: secondName },
          ctx,
        });
        yield* runMutator(customEmojiServerMutators.removeAlias, {
          args: { id: emoji.id, name: firstName },
          ctx,
        });

        const aliases = yield* db.customEmojiAlias.findMany({ where: { customEmojiId: emoji.id } });
        const captures = yield* posthog.getCapturedEvents;

        expect(aliases.map(({ name }) => name)).toEqual(["party.parrot"]);
        expect(captures.map(({ event }) => event)).toEqual([
          "custom_emoji_alias_added",
          "custom_emoji_alias_added",
          "custom_emoji_alias_removed",
        ]);
        expect(captures.map(({ properties }) => properties?.alias_count)).toEqual([1, 2, 1]);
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
    "captures a circle emoji alias with the circle",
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

        const name = yield* Schema.decode(CustomEmojiNameSchema)("fabia-hi");
        yield* runMutator(customEmojiServerMutators.addAlias, {
          args: { id: emoji.id, aliasId: createId(), name },
          ctx: { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
        });

        const captures = yield* posthog.getCapturedEvents;

        expect(captures.map(({ event }) => event)).toEqual(["custom_emoji_alias_added"]);
        expect(captures[0]?.properties).toMatchObject({
          custom_emoji_id: emoji.id,
          scope: "circle",
          target_circle_id: FABIA_TEAM_ID,
          circle_id: FABIA_TEAM_ID,
          alias_count: 1,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
