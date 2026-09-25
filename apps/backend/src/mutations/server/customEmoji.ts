import { TransactionService } from "@reintersect/effect/clientServices";
import { CustomEmojiMeaningSchema, CustomEmojiNameSchema } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { customEmojiClientMutators } from "@reintersect/zero/mutations";
import { Effect, Option, Schema } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

interface CustomEmojiScopeSource {
  readonly id: string;
  readonly teamId?: string | null;
}

const customEmojiScopeProperties = ({ id, teamId }: CustomEmojiScopeSource) =>
  Option.fromNullable(teamId).pipe(
    Option.match({
      onNone: () => ({ custom_emoji_id: id, scope: "workspace" as const }),
      onSome: (circleId) => ({
        custom_emoji_id: id,
        scope: "circle" as const,
        target_circle_id: circleId,
      }),
    }),
  );

const findCustomEmoji = Effect.fn("customEmoji.find.server")(function* (id: string) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(builder.customEmoji.where("id", "=", id).one())
    .pipe(Effect.andThen(Option.fromNullable));
});

export const customEmojiServerMutators = {
  rename: defineServerEffectMutator(
    Schema.Struct({ id: Schema.String, name: CustomEmojiNameSchema }),
    Effect.fn("customEmoji.rename.server")(function* ({ args: { id, name }, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* customEmojiClientMutators.rename.effect({ args: { id, name }, ctx });

      const emoji = yield* findCustomEmoji(id);
      const session = analytics.sessionFromCtx(ctx, { circleId: emoji.teamId ?? undefined });

      yield* defer(session.capture("custom_emoji_renamed", customEmojiScopeProperties(emoji)));
    }),
  ),
  setMeaning: defineServerEffectMutator(
    Schema.Struct({ id: Schema.String, meaning: Schema.NullOr(CustomEmojiMeaningSchema) }),
    Effect.fn("customEmoji.setMeaning.server")(function* ({ args: { id, meaning }, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* customEmojiClientMutators.setMeaning.effect({ args: { id, meaning }, ctx });

      const emoji = yield* findCustomEmoji(id);
      const session = analytics.sessionFromCtx(ctx, { circleId: emoji.teamId ?? undefined });

      yield* defer(
        session.capture("custom_emoji_meaning_set", {
          ...customEmojiScopeProperties(emoji),
          cleared: meaning === null,
        }),
      );
    }),
  ),
  remove: defineServerEffectMutator(
    Schema.Struct({ id: Schema.String }),
    Effect.fn("customEmoji.remove.server")(function* ({ args: { id }, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* customEmojiClientMutators.remove.effect({ args: { id }, ctx });

      const emoji = yield* findCustomEmoji(id);
      const session = analytics.sessionFromCtx(ctx, { circleId: emoji.teamId ?? undefined });

      yield* defer(session.capture("custom_emoji_removed", customEmojiScopeProperties(emoji)));
    }),
  ),
};
