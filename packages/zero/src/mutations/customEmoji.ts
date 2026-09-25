import { TransactionService } from "@reintersect/effect/clientServices";
import { CustomEmojiMeaningSchema, CustomEmojiNameSchema } from "@reintersect/effect/schema";
import { isStandardEmojiShortcode } from "@reintersect/tiptap/isomorphic/emoji";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import {
  AlreadyExistsException,
  InvalidArgumentException,
  NotAllowedException,
} from "#effect/errors";
import { activeCustomEmojiByName, manageableCustomEmoji, type SessionCtx } from "#helpers/index";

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

      yield* tx.mutate.customEmoji.update({
        id: emoji.id,
        name,
        activeName: name,
        updatedAt: now,
      });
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

      yield* tx.mutate.customEmoji.update({
        id: emoji.id,
        deletedAt: now,
        activeName: null,
        updatedAt: now,
      });
    }),
  ),
};
