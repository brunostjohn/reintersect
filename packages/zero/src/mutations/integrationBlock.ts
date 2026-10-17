import type { SessionCtx } from "#helpers/index";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  ActionRefAttrSchema,
  BLOCK_UI_LIMITS,
  InputNameSchema,
  KeySchema,
  TEXT_INPUT_MAX_LENGTH,
} from "@reintersect/tiptap/isomorphic/blockUi";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import { accessibleIntegrationBlock, administeredIntegrationBlock } from "#helpers/index";
import { assertCircleWritable } from "#mutations/lockedEntities";
import { lockIntegrationBlockRow } from "#mutations/locking";

const ChoiceValuesSchema = Schema.Array(KeySchema).pipe(
  Schema.minItems(1),
  Schema.maxItems(BLOCK_UI_LIMITS.choices),
);

export const IntegrationBlockViewerValueSchema = Schema.Union(
  ChoiceValuesSchema,
  KeySchema,
  Schema.Boolean,
);

export const IntegrationBlockActionInputSchema = Schema.Record({
  key: InputNameSchema,
  value: Schema.Union(
    Schema.String.pipe(Schema.maxLength(TEXT_INPUT_MAX_LENGTH)),
    Schema.Boolean,
    ChoiceValuesSchema,
  ),
});

export const IntegrationBlockIdArgsSchema = Schema.Struct({ blockId: Schema.String });

export const SetIntegrationBlockViewerValueArgsSchema = Schema.Struct({
  blockId: Schema.String,
  input: InputNameSchema,
  value: Schema.NullOr(IntegrationBlockViewerValueSchema),
});

export const DispatchIntegrationBlockActionArgsSchema = Schema.Struct({
  blockId: Schema.String,
  revision: Schema.NonNegativeInt,
  ref: ActionRefAttrSchema.fields.ref,
  input: Schema.optional(IntegrationBlockActionInputSchema),
});

export const findLockedIntegrationBlock = Effect.fn("integrationBlock.findLocked.client")(
  function* (blockId: string, ctx: SessionCtx) {
    const tx = yield* TransactionService;

    const blockQuery = accessibleIntegrationBlock(ctx)(
      builder.integrationBlock.where("id", "=", blockId),
    ).one();
    const candidate = yield* tx.run(blockQuery).pipe(Effect.andThen(Option.fromNullable));

    yield* lockIntegrationBlockRow(candidate.id);

    const block = yield* tx.run(blockQuery).pipe(Effect.andThen(Option.fromNullable));

    if (block.removedAt !== null) {
      return yield* new NotAllowedException({ message: "This block was removed" });
    }
    if (block.teamId !== null) yield* assertCircleWritable(block.teamId);

    return block;
  },
);

const assertNotFinal = (final: boolean) =>
  Effect.fail(new NotAllowedException({ message: "This block no longer takes changes" })).pipe(
    Effect.when(() => final),
  );

const assertBlockAdmin = Effect.fn("integrationBlock.assertBlockAdmin.client")(function* (
  blockId: string,
  ctx: SessionCtx,
) {
  const tx = yield* TransactionService;

  yield* tx
    .run(
      administeredIntegrationBlock(ctx)(builder.integrationBlock.where("id", "=", blockId)).one(),
    )
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(
          new NotAllowedException({
            message: "Only the person who added this block or an admin can reopen it",
          }),
        ),
      ),
    );
});

export const integrationBlockClientMutators = {
  setViewerValue: defineEffectMutator(
    SetIntegrationBlockViewerValueArgsSchema,
    Effect.fn("integrationBlock.setViewerValue.client")(function* ({
      args: { blockId, input, value },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const block = yield* findLockedIntegrationBlock(blockId, ctx);
      yield* assertNotFinal(block.final);
      const now = yield* Clock.currentTimeMillis;
      const key = { blockId, memberId: ctx.memberId, input };

      if (value === null) {
        return yield* tx.mutate.integrationBlockViewerValue.delete(key);
      }

      yield* tx.mutate.integrationBlockViewerValue.upsert({ ...key, value, updatedAt: now });
    }),
  ),
  reopen: defineEffectMutator(
    IntegrationBlockIdArgsSchema,
    Effect.fn("integrationBlock.reopen.client")(function* ({ args: { blockId }, ctx }) {
      const tx = yield* TransactionService;

      const block = yield* findLockedIntegrationBlock(blockId, ctx);
      if (!block.final) return;
      if (!block.reopenable) {
        return yield* new NotAllowedException({ message: "This block can't be reopened" });
      }
      if (block.createdByMemberId !== ctx.memberId) yield* assertBlockAdmin(blockId, ctx);
      const now = yield* Clock.currentTimeMillis;

      yield* tx.mutate.integrationBlock.update({ id: blockId, final: false, updatedAt: now });
    }),
  ),
};
