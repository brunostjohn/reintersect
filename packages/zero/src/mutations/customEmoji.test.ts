import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { CUSTOM_EMOJI_ALIAS_LIMIT, CustomEmojiNameSchema } from "@reintersect/effect/schema";
import { Array, Effect, Exit, Option, Schema } from "effect";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import {
  AlreadyExistsException,
  InvalidArgumentException,
  NotAllowedException,
} from "#effect/errors";
import { customEmojiClientMutators, teamClientMutators } from "#mutations/index";

const emojiName = Schema.decodeSync(CustomEmojiNameSchema);

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const austinCtx = { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

interface SeedCustomEmojiOptions {
  name: string;
  addedByMemberId: string;
  teamId?: string;
}

const seedCustomEmoji = Effect.fn("seedCustomEmoji")(function* ({
  name,
  addedByMemberId,
  teamId,
}: SeedCustomEmojiOptions) {
  const db = yield* PrismaService;

  return yield* db.customEmoji.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      addedByMemberId,
      teamId,
      name,
      activeName: name,
      image: `emoji/${name}.png`,
    },
  });
});

const findCustomEmoji = Effect.fn("findCustomEmoji")(function* (id: string) {
  const db = yield* PrismaService;

  return yield* db.customEmoji
    .findUnique({ where: { id } })
    .pipe(Effect.andThen(Option.fromNullable));
});

interface SeedCustomEmojiAliasOptions {
  customEmojiId: string;
  name: string;
}

const seedCustomEmojiAlias = Effect.fn("seedCustomEmojiAlias")(function* ({
  customEmojiId,
  name,
}: SeedCustomEmojiAliasOptions) {
  const db = yield* PrismaService;

  return yield* db.customEmojiAlias.create({
    data: { organizationId: REINTERSECT_ORG_ID, customEmojiId, name },
  });
});

const findAliasNames = Effect.fn("findAliasNames")(function* (customEmojiId: string) {
  const db = yield* PrismaService;

  const aliases = yield* db.customEmojiAlias.findMany({
    where: { customEmojiId },
    orderBy: { name: "asc" },
  });

  return Array.map(aliases, ({ name }) => name);
});

const nameTaken = (entityName: string) =>
  Exit.fail(new AlreadyExistsException({ message: "That name is already taken", entityName }));

describe("[zero.client] customEmoji.rename", () => {
  it.effect(
    "lets the member who added a workspace emoji rename it",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({ name: "party", addedByMemberId: FABIA_MEMBER_ID });

        const result = yield* runMutator(customEmojiClientMutators.rename, {
          args: { id: emoji.id, name: emojiName(" Party-Time ") },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const renamed = yield* findCustomEmoji(emoji.id);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(renamed.name).toBe("party-time");
        expect(renamed.activeName).toBe("party-time");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a workspace owner and admin rename another member's workspace emoji",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({ name: "party", addedByMemberId: FABIA_MEMBER_ID });

        const ownerResult = yield* runMutator(customEmojiClientMutators.rename, {
          args: { id: emoji.id, name: emojiName("owner-party") },
          ctx: brunoCtx,
        }).pipe(Effect.exit);
        const adminResult = yield* runMutator(customEmojiClientMutators.rename, {
          args: { id: emoji.id, name: emojiName("admin-party") },
          ctx: austinCtx,
        }).pipe(Effect.exit);
        const renamed = yield* findCustomEmoji(emoji.id);

        expect(ownerResult).toStrictEqual(Exit.succeed(undefined));
        expect(adminResult).toStrictEqual(Exit.succeed(undefined));
        expect(renamed.activeName).toBe("admin-party");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a circle owner rename that circle's emoji added by someone else",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({
          name: "wave",
          addedByMemberId: BRUNO_MEMBER_ID,
          teamId: FABIA_TEAM_ID,
        });

        const result = yield* runMutator(customEmojiClientMutators.rename, {
          args: { id: emoji.id, name: emojiName("fabia-wave") },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const renamed = yield* findCustomEmoji(emoji.id);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(renamed.activeName).toBe("fabia-wave");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a workspace admin who is not in the emoji's circle",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({
          name: "wave",
          addedByMemberId: FABIA_MEMBER_ID,
          teamId: FABIA_TEAM_ID,
        });

        const result = yield* runMutator(customEmojiClientMutators.rename, {
          args: { id: emoji.id, name: emojiName("austin-wave") },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "You cannot rename this emoji" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a plain member renaming someone else's workspace emoji",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({ name: "party", addedByMemberId: BRUNO_MEMBER_ID });

        const result = yield* runMutator(customEmojiClientMutators.rename, {
          args: { id: emoji.id, name: emojiName("fabia-party") },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const unchanged = yield* findCustomEmoji(emoji.id);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "You cannot rename this emoji" })),
        );
        expect(unchanged.activeName).toBe("party");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a name that belongs to a standard emoji",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({ name: "party", addedByMemberId: BRUNO_MEMBER_ID });

        const result = yield* runMutator(customEmojiClientMutators.rename, {
          args: { id: emoji.id, name: emojiName("smile") },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "That name belongs to a standard emoji",
              argumentName: "name",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a name another active emoji already holds",
    Effect.fn(
      function* () {
        yield* seedCustomEmoji({ name: "taken", addedByMemberId: FABIA_MEMBER_ID });
        const emoji = yield* seedCustomEmoji({ name: "party", addedByMemberId: BRUNO_MEMBER_ID });

        const result = yield* runMutator(customEmojiClientMutators.rename, {
          args: { id: emoji.id, name: emojiName("taken") },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new AlreadyExistsException({
              message: "That name is already taken",
              entityName: "customEmoji",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps its own name when renamed to the same name",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({
          name: "parrot-party",
          addedByMemberId: BRUNO_MEMBER_ID,
        });

        const result = yield* runMutator(customEmojiClientMutators.rename, {
          args: { id: emoji.id, name: emojiName("parrot-party") },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] customEmoji.setMeaning", () => {
  it.effect(
    "lets a manager set and then clear an emoji's meaning",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({ name: "party", addedByMemberId: FABIA_MEMBER_ID });

        const setResult = yield* runMutator(customEmojiClientMutators.setMeaning, {
          args: { id: emoji.id, meaning: "Shipped and celebrating" },
          ctx: brunoCtx,
        }).pipe(Effect.exit);
        const withMeaning = yield* findCustomEmoji(emoji.id);
        const clearResult = yield* runMutator(customEmojiClientMutators.setMeaning, {
          args: { id: emoji.id, meaning: null },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const cleared = yield* findCustomEmoji(emoji.id);

        expect(setResult).toStrictEqual(Exit.succeed(undefined));
        expect(withMeaning.meaning).toBe("Shipped and celebrating");
        expect(clearResult).toStrictEqual(Exit.succeed(undefined));
        expect(cleared.meaning).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a plain member editing someone else's emoji",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({ name: "party", addedByMemberId: BRUNO_MEMBER_ID });

        const result = yield* runMutator(customEmojiClientMutators.setMeaning, {
          args: { id: emoji.id, meaning: "Not mine to explain" },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const unchanged = yield* findCustomEmoji(emoji.id);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "You cannot edit this emoji" })),
        );
        expect(unchanged.meaning).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] customEmoji.remove", () => {
  it.effect(
    "soft-deletes the emoji and frees its name",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const emoji = yield* seedCustomEmoji({ name: "party", addedByMemberId: FABIA_MEMBER_ID });

        const result = yield* runMutator(customEmojiClientMutators.remove, {
          args: { id: emoji.id },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const removed = yield* findCustomEmoji(emoji.id);
        const reused = yield* db.customEmoji.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            name: "party",
            activeName: "party",
            image: "emoji/party-again.png",
          },
        });

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(removed.deletedAt).not.toBeNull();
        expect(removed.activeName).toBeNull();
        expect(removed.name).toBe("party");
        expect(reused.activeName).toBe("party");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a plain member removing someone else's emoji and an emoji already removed",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({ name: "party", addedByMemberId: BRUNO_MEMBER_ID });

        const foreignResult = yield* runMutator(customEmojiClientMutators.remove, {
          args: { id: emoji.id },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);

        yield* runMutator(customEmojiClientMutators.remove, {
          args: { id: emoji.id },
          ctx: brunoCtx,
        });

        const repeatedResult = yield* runMutator(customEmojiClientMutators.remove, {
          args: { id: emoji.id },
          ctx: brunoCtx,
        }).pipe(Effect.exit);
        const notAllowed = Exit.fail(
          new NotAllowedException({ message: "You cannot remove this emoji" }),
        );

        expect(foreignResult).toStrictEqual(notAllowed);
        expect(repeatedResult).toStrictEqual(notAllowed);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] team.delete custom emoji", () => {
  it.effect(
    "removes the circle's emoji and keeps them as removed workspace rows",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({
          name: "wave",
          addedByMemberId: FABIA_MEMBER_ID,
          teamId: FABIA_TEAM_ID,
        });
        const workspaceEmoji = yield* seedCustomEmoji({
          name: "party",
          addedByMemberId: FABIA_MEMBER_ID,
        });

        const result = yield* runMutator(teamClientMutators.delete, {
          args: { slug: "fabia-only" },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const removed = yield* findCustomEmoji(emoji.id);
        const untouched = yield* findCustomEmoji(workspaceEmoji.id);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(removed.teamId).toBeNull();
        expect(removed.deletedAt).not.toBeNull();
        expect(removed.activeName).toBeNull();
        expect(untouched.deletedAt).toBeNull();
        expect(untouched.activeName).toBe("party");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] customEmoji.addAlias", () => {
  it.effect(
    "lets a manager add aliases using the full name charset",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({ name: "party", addedByMemberId: FABIA_MEMBER_ID });

        const results = yield* Effect.forEach(["c++", "ship.it"], (name) =>
          runMutator(customEmojiClientMutators.addAlias, {
            args: { id: emoji.id, aliasId: createId(), name: emojiName(name) },
            ctx: fabiaCtx,
          }).pipe(Effect.exit),
        );
        const aliasNames = yield* findAliasNames(emoji.id);

        expect(results).toStrictEqual([Exit.succeed(undefined), Exit.succeed(undefined)]);
        expect(aliasNames).toEqual(["c++", "ship.it"]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a plain member adding an alias to someone else's emoji",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({ name: "party", addedByMemberId: BRUNO_MEMBER_ID });

        const result = yield* runMutator(customEmojiClientMutators.addAlias, {
          args: { id: emoji.id, aliasId: createId(), name: emojiName("fabia-party") },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const aliasNames = yield* findAliasNames(emoji.id);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "You cannot add an alias to this emoji" })),
        );
        expect(aliasNames).toEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses an alias that belongs to a standard emoji",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({ name: "party", addedByMemberId: BRUNO_MEMBER_ID });

        const result = yield* runMutator(customEmojiClientMutators.addAlias, {
          args: { id: emoji.id, aliasId: createId(), name: emojiName("thumbsup") },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "That name belongs to a standard emoji",
              argumentName: "name",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses an alias another emoji holds as its name or as an alias",
    Effect.fn(
      function* () {
        const other = yield* seedCustomEmoji({ name: "taken", addedByMemberId: FABIA_MEMBER_ID });
        const emoji = yield* seedCustomEmoji({ name: "party", addedByMemberId: BRUNO_MEMBER_ID });

        yield* seedCustomEmojiAlias({ customEmojiId: other.id, name: "taken-alias" });

        const canonicalResult = yield* runMutator(customEmojiClientMutators.addAlias, {
          args: { id: emoji.id, aliasId: createId(), name: emojiName("taken") },
          ctx: brunoCtx,
        }).pipe(Effect.exit);
        const aliasResult = yield* runMutator(customEmojiClientMutators.addAlias, {
          args: { id: emoji.id, aliasId: createId(), name: emojiName("taken-alias") },
          ctx: brunoCtx,
        }).pipe(Effect.exit);
        const aliasNames = yield* findAliasNames(emoji.id);

        expect(canonicalResult).toStrictEqual(nameTaken("customEmoji"));
        expect(aliasResult).toStrictEqual(nameTaken("customEmojiAlias"));
        expect(aliasNames).toEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses the emoji's own name as an alias",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({
          name: "parrot-party",
          addedByMemberId: BRUNO_MEMBER_ID,
        });

        const result = yield* runMutator(customEmojiClientMutators.addAlias, {
          args: { id: emoji.id, aliasId: createId(), name: emojiName("parrot-party") },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(nameTaken("customEmoji"));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses an alias past the per-emoji limit",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({ name: "party", addedByMemberId: BRUNO_MEMBER_ID });

        yield* Effect.forEach(Array.range(1, CUSTOM_EMOJI_ALIAS_LIMIT), (index) =>
          seedCustomEmojiAlias({ customEmojiId: emoji.id, name: `party-${index}` }),
        );

        const result = yield* runMutator(customEmojiClientMutators.addAlias, {
          args: { id: emoji.id, aliasId: createId(), name: emojiName("one-too-many") },
          ctx: brunoCtx,
        }).pipe(Effect.exit);
        const aliasNames = yield* findAliasNames(emoji.id);

        expect(result).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "An emoji can have at most 20 aliases",
              argumentName: "name",
            }),
          ),
        );
        expect(aliasNames).toHaveLength(CUSTOM_EMOJI_ALIAS_LIMIT);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] customEmoji.removeAlias", () => {
  it.effect(
    "removes one of the emoji's aliases",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({ name: "party", addedByMemberId: FABIA_MEMBER_ID });

        yield* seedCustomEmojiAlias({ customEmojiId: emoji.id, name: "yay" });
        yield* seedCustomEmojiAlias({ customEmojiId: emoji.id, name: "woo" });

        const result = yield* runMutator(customEmojiClientMutators.removeAlias, {
          args: { id: emoji.id, name: emojiName("yay") },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const aliasNames = yield* findAliasNames(emoji.id);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(aliasNames).toEqual(["woo"]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to remove an alias held by another emoji",
    Effect.fn(
      function* () {
        const other = yield* seedCustomEmoji({ name: "other", addedByMemberId: BRUNO_MEMBER_ID });
        const emoji = yield* seedCustomEmoji({ name: "party", addedByMemberId: BRUNO_MEMBER_ID });

        yield* seedCustomEmojiAlias({ customEmojiId: other.id, name: "yay" });

        const result = yield* runMutator(customEmojiClientMutators.removeAlias, {
          args: { id: emoji.id, name: emojiName("yay") },
          ctx: brunoCtx,
        }).pipe(Effect.exit);
        const otherAliasNames = yield* findAliasNames(other.id);

        expect(result).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "That alias does not belong to this emoji",
              argumentName: "name",
            }),
          ),
        );
        expect(otherAliasNames).toEqual(["yay"]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] customEmoji aliases across rename and remove", () => {
  it.effect(
    "renames an emoji to one of its own aliases and drops that alias",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({ name: "party", addedByMemberId: BRUNO_MEMBER_ID });

        yield* seedCustomEmojiAlias({ customEmojiId: emoji.id, name: "yay" });
        yield* seedCustomEmojiAlias({ customEmojiId: emoji.id, name: "woo" });

        const result = yield* runMutator(customEmojiClientMutators.rename, {
          args: { id: emoji.id, name: emojiName("yay") },
          ctx: brunoCtx,
        }).pipe(Effect.exit);
        const renamed = yield* findCustomEmoji(emoji.id);
        const aliasNames = yield* findAliasNames(emoji.id);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(renamed.activeName).toBe("yay");
        expect(aliasNames).toEqual(["woo"]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to rename an emoji to another emoji's alias",
    Effect.fn(
      function* () {
        const other = yield* seedCustomEmoji({ name: "other", addedByMemberId: BRUNO_MEMBER_ID });
        const emoji = yield* seedCustomEmoji({ name: "party", addedByMemberId: BRUNO_MEMBER_ID });

        yield* seedCustomEmojiAlias({ customEmojiId: other.id, name: "yay" });

        const result = yield* runMutator(customEmojiClientMutators.rename, {
          args: { id: emoji.id, name: emojiName("yay") },
          ctx: brunoCtx,
        }).pipe(Effect.exit);
        const unchanged = yield* findCustomEmoji(emoji.id);

        expect(result).toStrictEqual(nameTaken("customEmojiAlias"));
        expect(unchanged.activeName).toBe("party");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "frees a removed emoji's aliases for another emoji",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({ name: "party", addedByMemberId: BRUNO_MEMBER_ID });
        const other = yield* seedCustomEmoji({ name: "other", addedByMemberId: BRUNO_MEMBER_ID });

        yield* seedCustomEmojiAlias({ customEmojiId: emoji.id, name: "yay" });

        yield* runMutator(customEmojiClientMutators.remove, {
          args: { id: emoji.id },
          ctx: brunoCtx,
        });

        const result = yield* runMutator(customEmojiClientMutators.addAlias, {
          args: { id: other.id, aliasId: createId(), name: emojiName("yay") },
          ctx: brunoCtx,
        }).pipe(Effect.exit);
        const removedAliasNames = yield* findAliasNames(emoji.id);
        const otherAliasNames = yield* findAliasNames(other.id);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(removedAliasNames).toEqual([]);
        expect(otherAliasNames).toEqual(["yay"]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "drops a deleted circle's emoji aliases and keeps workspace aliases",
    Effect.fn(
      function* () {
        const emoji = yield* seedCustomEmoji({
          name: "wave",
          addedByMemberId: FABIA_MEMBER_ID,
          teamId: FABIA_TEAM_ID,
        });
        const workspaceEmoji = yield* seedCustomEmoji({
          name: "party",
          addedByMemberId: FABIA_MEMBER_ID,
        });

        yield* seedCustomEmojiAlias({ customEmojiId: emoji.id, name: "hello" });
        yield* seedCustomEmojiAlias({ customEmojiId: workspaceEmoji.id, name: "yay" });

        const result = yield* runMutator(teamClientMutators.delete, {
          args: { slug: "fabia-only" },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const circleAliasNames = yield* findAliasNames(emoji.id);
        const workspaceAliasNames = yield* findAliasNames(workspaceEmoji.id);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(circleAliasNames).toEqual([]);
        expect(workspaceAliasNames).toEqual(["yay"]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
