import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, TeamKindSchema } from "@reintersect/effect/schema";
import { Array, Effect, HashMap, HashSet, Match, Option, Predicate, pipe, Schema } from "effect";
import { builder } from "#builder";
import { isPrivateThreadKind } from "#chatImport/privacy";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { isAdminOrOwner, isTeamMember } from "#helpers/index";
import { confirmGroupPrivacy } from "#mutations/chatImportPrivacy";

export const CHAT_IMPORT_GROUP_NAME_MAX_LENGTH = 80;
export const CHAT_IMPORT_GROUPS_MAX = 200;
export const CHAT_IMPORT_FOLDS_MAX = 200;
export const CHAT_IMPORT_WIDENED_CHANNELS_MAX = 1000;

const CIRCLE_SLUG_PATTERN = /^[a-zA-Z0-9_-]+$/;

const DAY_MS = 86_400_000;

interface SlackChannelActivity {
  readonly activeDaysInWindow: number | null;
  readonly recentMessageCount: number | null;
  readonly activityCoveredSince: number | null;
}

interface ActivityWindow {
  readonly nowMs: number;
  readonly windowDays: number;
}

export const provenInactive = (
  { activeDaysInWindow, recentMessageCount, activityCoveredSince }: SlackChannelActivity,
  { nowMs, windowDays }: ActivityWindow,
) =>
  Option.match(Option.fromNullable(activeDaysInWindow), {
    onSome: (activeDays) => activeDays === 0,
    onNone: () =>
      recentMessageCount === 0 &&
      Option.exists(
        Option.fromNullable(activityCoveredSince),
        (coveredSince) => coveredSince <= nowMs - windowDays * DAY_MS,
      ),
  });

export const SLACK_BOT_FEED_MIN_SAMPLED_MESSAGES = 10;

export const SLACK_BOT_FEED_MIN_BOT_SHARE = 0.9;

export const SLACK_BOT_FEED_MAX_HUMAN_AUTHORS = 1;

interface SlackChannelAuthorship {
  readonly sampledMessageCount: number | null;
  readonly botMessageCount: number | null;
  readonly humanAuthorCount: number | null;
}

export const provenBotFeed = ({
  sampledMessageCount,
  botMessageCount,
  humanAuthorCount,
}: SlackChannelAuthorship) =>
  pipe(
    Option.all({
      sampled: Option.fromNullable(sampledMessageCount),
      bots: Option.fromNullable(botMessageCount),
      humans: Option.fromNullable(humanAuthorCount),
    }),
    Option.exists(
      ({ sampled, bots, humans }) =>
        sampled >= SLACK_BOT_FEED_MIN_SAMPLED_MESSAGES &&
        bots / sampled >= SLACK_BOT_FEED_MIN_BOT_SHARE &&
        humans <= SLACK_BOT_FEED_MAX_HUMAN_AUTHORS,
    ),
  );

export const disprovenBotFeed = (channel: SlackChannelAuthorship) =>
  (channel.sampledMessageCount ?? 0) >= SLACK_BOT_FEED_MIN_SAMPLED_MESSAGES &&
  !provenBotFeed(channel);

const SlackCircleTargetSchema = Schema.Union(
  Schema.TaggedStruct("existing", { teamId: Cuid2Schema }),
  Schema.TaggedStruct("create", {
    slug: Schema.Trim.pipe(Schema.nonEmptyString(), Schema.pattern(CIRCLE_SLUG_PATTERN)),
    visibility: Schema.Literal("public", "private"),
  }),
);

const SlackCircleGroupSchema = Schema.Struct({
  groupId: Cuid2Schema,
  name: Schema.Trim.pipe(
    Schema.nonEmptyString(),
    Schema.maxLength(CHAT_IMPORT_GROUP_NAME_MAX_LENGTH),
  ),
  emoji: Schema.Trim.pipe(Schema.nonEmptyString()),
  channelIds: Schema.NonEmptyArray(Schema.String),
  widenedChannelIds: Schema.Array(Schema.String).pipe(
    Schema.maxItems(CHAT_IMPORT_WIDENED_CHANNELS_MAX),
  ),
  target: SlackCircleTargetSchema,
  kind: Schema.optional(TeamKindSchema),
});

export const ConfirmSlackCirclesArgsSchema = Schema.Struct({
  importId: Cuid2Schema,
  createdAt: Schema.Int,
  groups: Schema.Array(SlackCircleGroupSchema).pipe(Schema.maxItems(CHAT_IMPORT_GROUPS_MAX)),
  folds: Schema.Array(Schema.Struct({ channelId: Schema.String, groupId: Cuid2Schema })).pipe(
    Schema.maxItems(CHAT_IMPORT_FOLDS_MAX),
  ),
  skippedChannelIds: Schema.Array(Schema.String),
});

type ConfirmedCircleKind = typeof TeamKindSchema.Type;

interface ConfirmedKindGroup {
  readonly groupId: string;
  readonly target: typeof SlackCircleTargetSchema.Type;
  readonly kind?: ConfirmedCircleKind | undefined;
}

interface ProposedKindGroup {
  readonly id: string;
  readonly teamId: string | null;
  readonly kind: ConfirmedCircleKind | null;
}

interface ConfirmedKindsOptions {
  readonly chat: boolean;
  readonly groups: ReadonlyArray<ConfirmedKindGroup>;
  readonly proposed: ReadonlyArray<ProposedKindGroup>;
  readonly teams: ReadonlyArray<{ readonly id: string; readonly kind: ConfirmedCircleKind }>;
}

export const confirmedKinds = ({ chat, groups, proposed, teams }: ConfirmedKindsOptions) => {
  const proposedById = HashMap.fromIterable(
    Array.map(proposed, (group) => [group.id, group] as const),
  );
  const teamKinds = HashMap.fromIterable(Array.map(teams, ({ id, kind }) => [id, kind] as const));

  return HashMap.fromIterable(
    Array.map(chat ? groups : [], ({ groupId, target, kind }) => {
      const proposal = HashMap.get(proposedById, groupId);
      const keepsMatch =
        target._tag === "existing" &&
        Option.exists(proposal, ({ teamId }) => teamId === target.teamId);
      const confirmed =
        target._tag === "existing"
          ? Option.getOrElse(HashMap.get(teamKinds, target.teamId), () => "chat" as const)
          : (kind ??
            Option.getOrElse(
              Option.flatMapNullable(proposal, (group) => group.kind),
              () => "chat" as const,
            ));

      return [
        groupId,
        { kind: confirmed, ...(keepsMatch ? {} : { matchSource: null, matchFacts: null }) },
      ] as const;
    }),
  );
};

const circleTargetColumns = Match.type<typeof SlackCircleTargetSchema.Type>().pipe(
  Match.tag("existing", ({ teamId }) => ({ teamId, createSlug: null })),
  Match.tag("create", ({ slug }) => ({ teamId: null, createSlug: slug })),
  Match.exhaustive,
);

export const chatImportClientMutators = {
  confirmCircles: defineEffectMutator(
    ConfirmSlackCirclesArgsSchema,
    Effect.fn("chatImport.confirmCircles.client")(function* ({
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

      const chatImport = yield* tx
        .run(
          builder.chatImport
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
            chatImport.status !== "active" ||
            Predicate.isNotNullable(chatImport.circlesConfirmedAt),
        ),
      );

      const importChannels = yield* tx.run(
        builder.chatImportChannel.where("importId", "=", importId),
      );
      const assignedChannelIds = pipe(
        groups,
        Array.flatMap(({ channelIds }) => channelIds),
        Array.appendAll(Array.map(folds, ({ channelId }) => channelId)),
        Array.appendAll(skippedChannelIds),
      );
      const importChannelIds = HashSet.fromIterable(Array.map(importChannels, ({ id }) => id));
      const channelsById = HashMap.fromIterable(
        Array.map(importChannels, (channel) => [channel.id, channel] as const),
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
        builder.chatImportGroup.where(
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

      const foldTargetGroupIds = HashSet.fromIterable(Array.map(folds, ({ groupId }) => groupId));
      const partnerChannelIds = pipe(
        groups,
        Array.filter(
          ({ groupId, channelIds, target }) =>
            channelIds.length === 1 &&
            target._tag === "create" &&
            !HashSet.has(foldTargetGroupIds, groupId),
        ),
        Array.flatMap(({ channelIds }) => channelIds),
        Array.filter((id) =>
          Option.exists(
            HashMap.get(channelsById, id),
            ({ sharedWithTeamIds }) => sharedWithTeamIds.length > 0,
          ),
        ),
        HashSet.fromIterable,
      );
      const keepsReconnect = (id: string) =>
        HashSet.has(partnerChannelIds, id) &&
        Option.exists(
          HashMap.get(channelsById, id),
          ({ reconnectAfterImport }) => reconnectAfterImport,
        );

      const existingTeamIds = pipe(
        groups,
        Array.filterMap(({ target }) =>
          target._tag === "existing" ? Option.some(target.teamId) : Option.none(),
        ),
        Array.dedupe,
      );
      const workspaceTeams = yield* tx.run(
        builder.team
          .where("id", "IN", existingTeamIds)
          .where("orgId", "=", ctx.orgId)
          .where(({ cmp, exists, or }) =>
            or(cmp("visibility", "=", "public"), exists("teamMembers", isTeamMember(ctx))),
          ),
      );

      yield* Effect.fail(
        new NotAllowedException({ message: "That Circle isn't in this Workspace." }),
      ).pipe(Effect.when(() => workspaceTeams.length !== existingTeamIds.length));

      const privacy = yield* confirmGroupPrivacy({
        generalGroupIds: pipe(
          existingGroups,
          Array.filter(({ isGeneral }) => isGeneral),
          Array.map(({ id }) => id),
          HashSet.fromIterable,
        ),
        groups,
        folds,
        channelsById,
        teams: workspaceTeams,
      });
      const groupKinds = confirmedKinds({
        chat: chatImport.historyMode === "chat",
        groups,
        proposed: existingGroups,
        teams: workspaceTeams,
      });
      const confirmedGroups = Array.map(
        Array.zip(groups, privacy),
        (
          [{ groupId, name, emoji, target }, { widenedChannelIds, createVisibility }],
          position,
        ) => ({
          id: groupId,
          importId,
          name,
          emoji,
          position,
          confirmed: true,
          ...circleTargetColumns(target),
          ...Option.getOrElse(HashMap.get(groupKinds, groupId), () => ({})),
          createVisibility,
          widenedChannelIds: [...widenedChannelIds],
          updatedAt: createdAt,
        }),
      );

      const importGroups = yield* tx.run(builder.chatImportGroup.where("importId", "=", importId));

      yield* tx.mutate.chatImportGroup.updateMany(
        Array.filter(confirmedGroups, ({ id }) => HashSet.has(existingGroupIds, id)),
      );
      yield* tx.mutate.chatImportGroup.insertMany(
        pipe(
          confirmedGroups,
          Array.filter(({ id }) => !HashSet.has(existingGroupIds, id)),
          Array.map((group) => ({ ...group, isGeneral: false, createdAt })),
        ),
      );

      const activityWindow = { nowMs: createdAt, windowDays: chatImport.windowDays };
      const skippedChannels = pipe(
        skippedChannelIds,
        Array.filterMap((id) => HashMap.get(channelsById, id)),
        Array.map((channel) => ({
          id: channel.id,
          skipReason: Match.value(channel.skipReason).pipe(
            Match.when(
              () => isPrivateThreadKind(channel.kind),
              () => "private" as const,
            ),
            Match.when(Match.is("archived", "empty"), (proposed) => proposed),
            Match.when(
              () => provenInactive(channel, activityWindow),
              () => "inactive" as const,
            ),
            Match.when(
              (proposed) =>
                provenBotFeed(channel) || (proposed === "botFeed" && !disprovenBotFeed(channel)),
              () => "botFeed" as const,
            ),
            Match.orElse(() => "user" as const),
          ),
        })),
      );

      yield* tx.mutate.chatImportChannel.updateMany([
        ...Array.flatMap(groups, ({ groupId, channelIds }) =>
          Array.map(channelIds, (id) => ({
            id,
            groupId,
            decision: channelIds.length > 1 ? ("merge" as const) : ("keep" as const),
            skipReason: null,
            reconnectAfterImport: keepsReconnect(id),
            updatedAt: createdAt,
          })),
        ),
        ...Array.map(folds, ({ channelId, groupId }) => ({
          id: channelId,
          groupId,
          decision: "fold" as const,
          skipReason: null,
          reconnectAfterImport: false,
          updatedAt: createdAt,
        })),
        ...Array.map(skippedChannels, ({ id, skipReason }) => ({
          id,
          groupId: null,
          decision: "skip" as const,
          skipReason,
          reconnectAfterImport: false,
          updatedAt: createdAt,
        })),
      ]);

      yield* tx.mutate.chatImportGroup.deleteMany(
        pipe(
          importGroups,
          Array.filter(({ id }) => !HashSet.has(confirmedGroupIds, id)),
          Array.map(({ id }) => ({ id })),
        ),
      );

      yield* tx.mutate.chatImport.update({
        id: importId,
        circlesConfirmedAt: createdAt,
        circlesConfirmedByMemberId: ctx.memberId,
        circlesStatus: "queued",
        wizardStep: HashSet.size(partnerChannelIds) > 0 ? "partners" : "people",
        updatedAt: createdAt,
      });

      return {
        proposalChannels: importChannels,
        proposalGroups: importGroups,
        skippedChannels,
        privacy,
        groupKinds,
      };
    }),
  ),
};
