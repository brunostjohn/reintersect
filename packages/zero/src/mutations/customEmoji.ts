import { TransactionService } from "@reintersect/effect/clientServices";
import {
  CUSTOM_EMOJI_ALIAS_LIMIT,
  Cuid2Schema,
  CustomEmojiMeaningSchema,
  CustomEmojiNameSchema,
} from "@reintersect/effect/schema";
import { isStandardEmojiShortcode } from "@reintersect/tiptap/isomorphic/emoji";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import {
  AlreadyExistsException,
  InvalidArgumentException,
  NotAllowedException,
} from "#effect/errors";
import {
  activeCustomEmojiByName,
  customEmojiAliasByName,
  manageableCustomEmoji,
  type SessionCtx,
  type WithOrgId,
} from "#helpers/index";

interface FindManageableCustomEmojiOptions {
  id: string;
  ctx: SessionCtx;
  message: string;
}

const findManageableCustomEmoji = Effect.fn("customEmoji.findManageable.client")(function* ({
  id,
  ctx,
  message,
}: FindManageableCustomEmojiOptions) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(manageableCustomEmoji(ctx)(builder.customEmoji.where("id", "=", id)).one())
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () => new NotAllowedException({ message })),
    );
});

const findAliasHolder = Effect.fn("customEmoji.findAliasHolder.client")(function* (
  ctx: WithOrgId,
  name: string,
) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(customEmojiAliasByName(ctx, name)(builder.customEmojiAlias).one())
    .pipe(Effect.map(Option.fromNullable));
});

const deleteAliasesOf = Effect.fn("customEmoji.deleteAliasesOf.client")(function* (
  emojiId: string,
) {
  const tx = yield* TransactionService;

  const aliases = yield* tx.run(builder.customEmojiAlias.where("customEmojiId", "=", emojiId));

  yield* tx.mutate.customEmojiAlias
    .deleteMany(Array.map(aliases, ({ id }) => ({ id })))
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(aliases)));
});

export const customEmojiClientMutators = {
  rename: defineEffectMutator(
    Schema.Struct({ id: Schema.String, name: CustomEmojiNameSchema }),
    Effect.fn("customEmoji.rename.client")(function* ({ args: { id, name }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      if (isStandardEmojiShortcode(name))
        return yield* new InvalidArgumentException({
          message: "That name belongs to a standard emoji",
          argumentName: "name",
        });

      const emoji = yield* findManageableCustomEmoji({
        id,
        ctx,
        message: "You cannot rename this emoji",
      });
      const taken = yield* tx
        .run(activeCustomEmojiByName(ctx, name)(builder.customEmoji).where("id", "!=", id).one())
        .pipe(Effect.map(Option.fromNullable));

      if (Option.isSome(taken))
        return yield* new AlreadyExistsException({
          message: "That name is already taken",
          entityName: "customEmoji",
        });

      const ownAlias = yield* findAliasHolder(ctx, name).pipe(
        Effect.filterOrFail(
          (holder) => !Option.exists(holder, ({ customEmojiId }) => customEmojiId !== emoji.id),
          () =>
            new AlreadyExistsException({
              message: "That name is already taken",
              entityName: "customEmojiAlias",
            }),
        ),
      );

      yield* Option.match(ownAlias, {
        onNone: () => Effect.void,
        onSome: ({ id: aliasId }) => tx.mutate.customEmojiAlias.delete({ id: aliasId }),
      });
      yield* tx.mutate.customEmoji.update({
        id: emoji.id,
        name,
        activeName: name,
        updatedAt: now,
      });
    }),
  ),
  addAlias: defineEffectMutator(
    Schema.Struct({ id: Schema.String, aliasId: Cuid2Schema, name: CustomEmojiNameSchema }),
    Effect.fn("customEmoji.addAlias.client")(function* ({ args: { id, aliasId, name }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      if (isStandardEmojiShortcode(name))
        return yield* new InvalidArgumentException({
          message: "That name belongs to a standard emoji",
          argumentName: "name",
        });

      const emoji = yield* findManageableCustomEmoji({
        id,
        ctx,
        message: "You cannot add an alias to this emoji",
      });
      const canonicalHolder = yield* tx
        .run(activeCustomEmojiByName(ctx, name)(builder.customEmoji).one())
        .pipe(Effect.map(Option.fromNullable));

      if (Option.isSome(canonicalHolder))
        return yield* new AlreadyExistsException({
          message: "That name is already taken",
          entityName: "customEmoji",
        });

      const aliasHolder = yield* findAliasHolder(ctx, name);

      if (Option.isSome(aliasHolder))
        return yield* new AlreadyExistsException({
          message: "That name is already taken",
          entityName: "customEmojiAlias",
        });

      const aliases = yield* tx.run(builder.customEmojiAlias.where("customEmojiId", "=", emoji.id));

      if (aliases.length >= CUSTOM_EMOJI_ALIAS_LIMIT)
        return yield* new InvalidArgumentException({
          message: `An emoji can have at most ${CUSTOM_EMOJI_ALIAS_LIMIT} aliases`,
          argumentName: "name",
        });

      yield* tx.mutate.customEmojiAlias.insert({
        id: aliasId,
        organizationId: ctx.orgId,
        customEmojiId: emoji.id,
        name,
        createdAt: now,
      });
    }),
  ),
  removeAlias: defineEffectMutator(
    Schema.Struct({ id: Schema.String, name: CustomEmojiNameSchema }),
    Effect.fn("customEmoji.removeAlias.client")(function* ({ args: { id, name }, ctx }) {
      const tx = yield* TransactionService;

      const emoji = yield* findManageableCustomEmoji({
        id,
        ctx,
        message: "You cannot remove an alias from this emoji",
      });
      const alias = yield* findAliasHolder(ctx, name).pipe(
        Effect.andThen((holder) =>
          Option.filter(holder, ({ customEmojiId }) => customEmojiId === emoji.id),
        ),
        Effect.catchTag(
          "NoSuchElementException",
          () =>
            new InvalidArgumentException({
              message: "That alias does not belong to this emoji",
              argumentName: "name",
            }),
        ),
      );

      yield* tx.mutate.customEmojiAlias.delete({ id: alias.id });
    }),
  ),
  setMeaning: defineEffectMutator(
    Schema.Struct({ id: Schema.String, meaning: Schema.NullOr(CustomEmojiMeaningSchema) }),
    Effect.fn("customEmoji.setMeaning.client")(function* ({ args: { id, meaning }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const emoji = yield* findManageableCustomEmoji({
        id,
        ctx,
        message: "You cannot edit this emoji",
      });

      yield* tx.mutate.customEmoji.update({ id: emoji.id, meaning, updatedAt: now });
    }),
  ),
  remove: defineEffectMutator(
    Schema.Struct({ id: Schema.String }),
    Effect.fn("customEmoji.remove.client")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const emoji = yield* findManageableCustomEmoji({
        id,
        ctx,
        message: "You cannot remove this emoji",
      });

      yield* deleteAliasesOf(emoji.id);
      yield* tx.mutate.customEmoji.update({
        id: emoji.id,
        deletedAt: now,
        activeName: null,
        updatedAt: now,
      });
    }),
  ),
};
