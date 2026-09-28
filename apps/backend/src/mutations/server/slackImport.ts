import type { DefaultContext } from "@reintersect/database/zero";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { isAdminOrOwner } from "@reintersect/zero/helpers";
import {
  ConfirmSlackCirclesArgsSchema,
  freeCircleSlug,
  slackImportClientMutators,
} from "@reintersect/zero/mutations";
import { Array, Effect, Option, Predicate, pipe } from "effect";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { teamServerMutators } from "#mutations/server/team";
import { defineServerEffectMutator } from "#zero/effect/server";

type SlackCircleGroup = (typeof ConfirmSlackCirclesArgsSchema.Type)["groups"][number];

interface AssertCirclesConfirmableOptions {
  readonly importId: string;
  readonly ctx: DefaultContext;
}

const assertCirclesConfirmable = Effect.fn("slackImport.confirmCircles.assertConfirmable")(
  function* ({ importId, ctx }: AssertCirclesConfirmableOptions) {
    const tx = yield* TransactionService;

    const admin = yield* tx.run(
      isAdminOrOwner(ctx)(builder.member).where("organizationId", "=", ctx.orgId).one(),
    );
    const slackImport = yield* tx.run(
      builder.slackImport.where("id", "=", importId).where("organizationId", "=", ctx.orgId).one(),
    );

    const confirmable = pipe(
      Option.fromNullable(slackImport),
      Option.filter(
        ({ status, circlesConfirmedAt }) =>
          status === "active" && Predicate.isNullable(circlesConfirmedAt),
      ),
      Option.isSome,
    );

    if (admin === undefined || !confirmable) {
      return yield* new NotAllowedException({
        message: "This import can't change its Circles anymore.",
      });
    }
  },
);

interface CreateCircleOptions {
  readonly group: SlackCircleGroup;
  readonly createdAt: number;
  readonly ctx: DefaultContext;
}

const createCircle = Effect.fn("slackImport.confirmCircles.createCircle")(function* ({
  group: { target, ...group },
  createdAt,
  ctx,
}: CreateCircleOptions) {
  if (target._tag === "existing") return { ...group, target };

  const slug = yield* freeCircleSlug({ slug: target.slug, orgId: ctx.orgId });

  yield* teamServerMutators.create.effect({
    args: {
      id: target.teamId,
      teamMemberId: target.teamMemberId,
      slug,
      name: group.name,
      emoji: group.emoji,
      visibility: target.visibility,
      createdAt,
    },
    ctx,
  });

  return { ...group, target: { _tag: "existing" as const, teamId: target.teamId } };
});

export const slackImportServerMutators = {
  confirmCircles: defineServerEffectMutator(
    ConfirmSlackCirclesArgsSchema,
    Effect.fn("slackImport.confirmCircles.server")(function* ({
      args: { importId, createdAt: rawCreatedAt, groups, folds, skippedChannelIds },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;

      const createdAt = yield* clampCreatedAt(rawCreatedAt);

      yield* assertCirclesConfirmable({ importId, ctx });

      const resolvedGroups = yield* Effect.forEach(groups, (group) =>
        createCircle({ group, createdAt, ctx }),
      );

      yield* slackImportClientMutators.confirmCircles.effect({
        args: { importId, createdAt, groups: resolvedGroups, folds, skippedChannelIds },
        ctx,
      });

      const [mergedGroups, keptGroups] = Array.partition(
        groups,
        ({ channelIds }) => channelIds.length === 1,
      );

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("slack_import_circles_confirmed", {
          import_id: importId,
          kept: keptGroups.length,
          merged: Array.flatMap(mergedGroups, ({ channelIds }) => channelIds).length,
          skipped: skippedChannelIds.length,
          folded: folds.length,
          circles_created: Array.filter(groups, ({ target }) => target._tag === "create").length,
        }),
      );
    }),
  ),
};
