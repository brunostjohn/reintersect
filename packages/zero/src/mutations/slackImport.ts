import type { DefaultContext } from "@reintersect/database/zero";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Array, Effect, HashMap, HashSet, Option, Predicate, pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { isAdminOrOwner } from "#helpers/index";
import { freeCircleSlug, teamClientMutators } from "#mutations/team";

export const SLACK_IMPORT_GROUP_NAME_MAX_LENGTH = 80;
export const SLACK_IMPORT_GROUPS_MAX = 200;
export const SLACK_IMPORT_FOLDS_MAX = 200;

const SlackCircleTargetSchema = Schema.Union(
  Schema.TaggedStruct("existing", { teamId: Cuid2Schema }),
  Schema.TaggedStruct("create", {
    teamId: Cuid2Schema,
    teamMemberId: Cuid2Schema,
    slug: Schema.Trim.pipe(Schema.nonEmptyString()),
    visibility: Schema.Literal("public", "private"),
  }),
);

const SlackCircleGroupSchema = Schema.Struct({
  groupId: Cuid2Schema,
  name: Schema.Trim.pipe(
    Schema.nonEmptyString(),
    Schema.maxLength(SLACK_IMPORT_GROUP_NAME_MAX_LENGTH),
  ),
  emoji: Schema.Trim.pipe(Schema.nonEmptyString()),
  channelIds: Schema.NonEmptyArray(Schema.String),
  target: SlackCircleTargetSchema,
});

export const ConfirmSlackCirclesArgsSchema = Schema.Struct({
  importId: Cuid2Schema,
  createdAt: Schema.Int,
  groups: Schema.Array(SlackCircleGroupSchema).pipe(Schema.maxItems(SLACK_IMPORT_GROUPS_MAX)),
  folds: Schema.Array(Schema.Struct({ channelId: Schema.String, groupId: Cuid2Schema })).pipe(
    Schema.maxItems(SLACK_IMPORT_FOLDS_MAX),
  ),
  skippedChannelIds: Schema.Array(Schema.String),
});

type SlackCircleGroup = typeof SlackCircleGroupSchema.Type;

interface ResolveCircleTargetOptions {
  group: SlackCircleGroup;
  createdAt: number;
  ctx: DefaultContext;
}

const resolveCircleTarget = Effect.fn("slackImport.resolveCircleTarget")(function* ({
  group: { name, emoji, target },
  createdAt,
  ctx,
}: ResolveCircleTargetOptions) {
  const tx = yield* TransactionService;

  if (target._tag === "create") {
    const slug = yield* freeCircleSlug({ slug: target.slug, orgId: ctx.orgId });

    yield* teamClientMutators.create.effect({
      args: {
        name,
        slug,
        emoji,
        id: target.teamId,
        teamMemberId: target.teamMemberId,
        visibility: target.visibility,
        createdAt,
      },
      ctx,
    });

    return target.teamId;
  }

  yield* tx
    .run(builder.team.where("id", "=", target.teamId).where("orgId", "=", ctx.orgId).one())
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new NotAllowedException({ message: "That Circle isn't in this Workspace." })),
      ),
    );

  return target.teamId;
});

export const slackImportClientMutators = {
  confirmCircles: defineEffectMutator(
    ConfirmSlackCirclesArgsSchema,
    Effect.fn("slackImport.confirmCircles.client")(function* ({
      args: { importId, createdAt, groups, folds, skippedChannelIds },
      ctx,
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          builder.organization
            .where("id", "=", ctx.orgId)
            .whereExists("members", isAdminOrOwner(ctx), { scalar: true })
            .one(),
        )
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.catchTag("NoSuchElementException", () =>
            Effect.fail(
              new NotAllowedException({ message: "Only Workspace admins can import from Slack." }),
            ),
          ),
        );

      const slackImport = yield* tx
        .run(
          builder.slackImport
            .where("id", "=", importId)
            .where("organizationId", "=", ctx.orgId)
            .one(),
        )
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.catchTag("NoSuchElementException", () =>
            Effect.fail(
              new NotAllowedException({ message: "That Slack import isn't in this Workspace." }),
            ),
          ),
        );

      yield* Effect.fail(
        new NotAllowedException({ message: "This import can't change its Circles anymore." }),
      ).pipe(
        Effect.when(
          () =>
            slackImport.status !== "active" ||
            Predicate.isNotNullable(slackImport.circlesConfirmedAt),
        ),
      );

      const importChannels = yield* tx.run(
        builder.slackImportChannel.where("importId", "=", importId),
      );
      const assignedChannelIds = pipe(
        groups,
        Array.flatMap(({ channelIds }) => channelIds),
        Array.appendAll(Array.map(folds, ({ channelId }) => channelId)),
        Array.appendAll(skippedChannelIds),
      );
      const importChannelIds = HashSet.fromIterable(Array.map(importChannels, ({ id }) => id));
      const existingSkipReasons = HashMap.fromIterable(
        Array.filterMap(importChannels, ({ id, skipReason }) =>
          Option.map(Option.fromNullable(skipReason), (reason) => [id, reason] as const),
        ),
      );
      const coversEveryChannelOnce =
        assignedChannelIds.length === HashSet.size(importChannelIds) &&
        HashSet.size(HashSet.fromIterable(assignedChannelIds)) === assignedChannelIds.length &&
        Array.every(assignedChannelIds, (id) => HashSet.has(importChannelIds, id));

      yield* Effect.fail(
        new InvalidArgumentException({
          message: "Every Slack channel needs exactly one place.",
          argumentName: "groups",
        }),
      ).pipe(Effect.when(() => !coversEveryChannelOnce));

      const existingGroups = yield* tx.run(
        builder.slackImportGroup.where(
          "id",
          "IN",
          Array.map(groups, ({ groupId }) => groupId),
        ),
      );

      const existingGroupIds = HashSet.fromIterable(Array.map(existingGroups, ({ id }) => id));
      const confirmedGroupIds = HashSet.fromIterable(Array.map(groups, ({ groupId }) => groupId));

      yield* Effect.fail(
        new InvalidArgumentException({
          message: "Each group needs its own id in this import.",
          argumentName: "groups",
        }),
      ).pipe(
        Effect.when(
          () =>
            HashSet.size(confirmedGroupIds) !== groups.length ||
            Array.some(existingGroups, (group) => group.importId !== importId),
        ),
      );

      const generalChannelIds = pipe(
        importChannels,
        Array.filter(({ isGeneral }) => isGeneral),
        Array.map(({ id }) => id),
        HashSet.fromIterable,
      );

      yield* Effect.fail(
        new InvalidArgumentException({
          message: "A folded channel needs one of the confirmed Circles.",
          argumentName: "folds",
        }),
      ).pipe(
        Effect.when(() =>
          Array.some(folds, ({ groupId }) => !HashSet.has(confirmedGroupIds, groupId)),
        ),
      );
      yield* Effect.fail(
        new InvalidArgumentException({
          message: "The general channel can't fold into a conversation.",
          argumentName: "folds",
        }),
      ).pipe(
        Effect.when(() =>
          Array.some(folds, ({ channelId }) => HashSet.has(generalChannelIds, channelId)),
        ),
      );

      const importGroups = yield* tx.run(builder.slackImportGroup.where("importId", "=", importId));

      const confirmedGroups = yield* Effect.forEach(groups, (group, position) =>
        resolveCircleTarget({ group, createdAt, ctx }).pipe(
          Effect.map((teamId) => ({
            id: group.groupId,
            importId,
            name: group.name,
            emoji: group.emoji,
            position,
            confirmed: true,
            teamId,
            updatedAt: createdAt,
          })),
        ),
      );

      yield* tx.mutate.slackImportGroup.updateMany(
        Array.filter(confirmedGroups, ({ id }) => HashSet.has(existingGroupIds, id)),
      );
      yield* tx.mutate.slackImportGroup.insertMany(
        pipe(
          confirmedGroups,
          Array.filter(({ id }) => !HashSet.has(existingGroupIds, id)),
          Array.map((group) => ({ ...group, isGeneral: false, createdAt })),
        ),
      );

      yield* tx.mutate.slackImportChannel.updateMany([
        ...Array.flatMap(groups, ({ groupId, channelIds }) =>
          Array.map(channelIds, (id) => ({
            id,
            groupId,
            decision: channelIds.length > 1 ? ("merge" as const) : ("keep" as const),
            skipReason: null,
            updatedAt: createdAt,
          })),
        ),
        ...Array.map(folds, ({ channelId, groupId }) => ({
          id: channelId,
          groupId,
          decision: "fold" as const,
          skipReason: null,
          updatedAt: createdAt,
        })),
        ...Array.map(skippedChannelIds, (id) => ({
          id,
          groupId: null,
          decision: "skip" as const,
          skipReason: Option.getOrElse(HashMap.get(existingSkipReasons, id), () => "user" as const),
          updatedAt: createdAt,
        })),
      ]);

      yield* tx.mutate.slackImportGroup.deleteMany(
        pipe(
          importGroups,
          Array.filter(({ id }) => !HashSet.has(confirmedGroupIds, id)),
          Array.map(({ id }) => ({ id })),
        ),
      );

      yield* tx.mutate.slackImport.update({
        id: importId,
        circlesConfirmedAt: createdAt,
        wizardStep: "people",
        updatedAt: createdAt,
      });
    }),
  ),
};
