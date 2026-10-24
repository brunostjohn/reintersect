import { connectionKindLock, initialChatReadEntryId } from "@reintersect/database/circleChat";
import { TransactionService } from "@reintersect/effect/clientServices";
import { CircleKindLockedByConnectionError } from "@reintersect/effect/errors";
import {
  CircleAgentLevelSchema,
  Cuid2Schema,
  isEveryoneCircle,
  isReservedCircleSlug,
  SettableCircleJoinPolicySchema,
  type TeamKind,
  TeamKindSchema,
} from "@reintersect/effect/schema";
import { Array, Clock, Effect, HashMap, Option, Predicate, pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import {
  AlreadyExistsException,
  EveryoneCircleException,
  InvalidArgumentException,
  NotAllowedException,
} from "#effect/errors";
import {
  CircleSlugSuffixesSchema,
  circleSlugCandidates,
  LEGACY_TEAM_INSERT_DEFAULTS,
  peerForTeam,
  teamHead,
  withConnectionPeers,
} from "#helpers/index";
import { SetCircleKindArgsSchema } from "#mutations/circleChat/schemas";
import { logCircleTombstones } from "#mutations/circleChat/serverHooks";
import { updateTeamMemberReadState } from "#mutations/circleState";
import {
  findLockedAccessibleTeamById,
  findLockedAccessibleTeamBySlug,
} from "#mutations/lockedEntities";
import { lockOrganizationRow } from "#mutations/locking";

export const TEAM_DESCRIPTION_MAX_LENGTH = 500;

const CONNECTION_KIND_LOCK_MESSAGES = {
  chat: "Connected circles stay chat while the connection is live",
  posts: "Forum and media channels need a conversations circle",
} satisfies Record<TeamKind, string>;

export const CircleDescriptionSchema = Schema.NullOr(
  Schema.Trim.pipe(Schema.maxLength(TEAM_DESCRIPTION_MAX_LENGTH)),
);

export const SetCircleAgentLevelArgsSchema = Schema.Struct({
  teamId: Cuid2Schema,
  level: Schema.NullOr(CircleAgentLevelSchema),
});

export const UpdateCircleEmojiArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  emoji: Schema.Trim.pipe(Schema.nonEmptyString(), Schema.maxLength(32)),
});

interface FreeCircleSlugOptions {
  readonly suffixes: readonly string[];
  readonly slug: string;
  readonly orgId: string;
}

export const freeCircleSlug = Effect.fn("team.freeCircleSlug")(function* ({
  slug,
  suffixes,
  orgId,
}: FreeCircleSlugOptions) {
  const tx = yield* TransactionService;

  yield* lockOrganizationRow(orgId);

  const free = yield* Effect.findFirst(
    pipe(
      circleSlugCandidates({ slug, suffixes }),
      Array.filter((candidate) => !isReservedCircleSlug(candidate)),
    ),
    (candidate) =>
      tx
        .run(builder.team.where("slug", "=", candidate).where("orgId", "=", orgId).one())
        .pipe(Effect.map(Predicate.isNullable)),
  );

  return yield* Option.match(free, {
    onNone: () =>
      Effect.fail(
        new AlreadyExistsException({
          message: "Circle URL candidates are taken. Try again.",
          entityName: "team",
        }),
      ),
    onSome: Effect.succeed,
  });
});

interface ProvisionTeamMembersOptions {
  teamId: string;
  orgId: string;
  createdAt: number;
}

const provisionTeamMembersForEveryone = Effect.fn("provisionTeamMembersForEveryone")(function* ({
  teamId,
  orgId,
  createdAt,
}: ProvisionTeamMembersOptions) {
  const tx = yield* TransactionService;

  const activeOrgMembers = yield* tx.run(
    builder.member.where("organizationId", "=", orgId).where("deactivated", "=", false),
  );

  const existingTeamMembers = yield* tx.run(builder.teamMember.where("teamId", "=", teamId));
  const team = yield* tx
    .run(builder.team.where("id", "=", teamId).related("head").one())
    .pipe(Effect.andThen(Option.fromNullable));
  const head = teamHead(team);
  const readState = {
    lastSeenActivityId: head.latestActivityId,
    chatReadEntryId: initialChatReadEntryId({
      latestStreamEntryId: head.latestStreamEntryId,
      at: createdAt,
    }),
  };

  const existingByMemberId = pipe(
    existingTeamMembers,
    Array.map((teamMember) => [teamMember.memberId, teamMember] as const),
    HashMap.fromIterable,
  );

  const toReactivate = pipe(
    activeOrgMembers,
    Array.filterMap((member) =>
      pipe(
        HashMap.get(existingByMemberId, member.id),
        Option.filter(({ disabled }) => disabled),
        Option.map(({ id }) => ({
          id,
          disabled: false,
          joinedAt: null,
          updatedAt: createdAt,
        })),
      ),
    ),
  );

  const toInsert = pipe(
    activeOrgMembers,
    Array.filter((m) => !HashMap.has(existingByMemberId, m.id)),
    Array.map((m) => ({
      id: `${teamId}_${m.id}`,
      memberId: m.id,
      teamId,
      disabled: false,
      role: "member" as const,
      notificationMode: "all" as const,
      chatNotificationMode: "conversations" as const,
      joinedAt: null,
      createdAt,
      updatedAt: createdAt,
    })),
  );

  yield* tx.mutate.teamMember
    .updateMany(toReactivate)
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(toReactivate)));
  yield* Effect.forEach(toReactivate, ({ id }) => updateTeamMemberReadState({ id, ...readState }), {
    discard: true,
  });
  yield* tx.mutate.teamMember
    .insertMany(toInsert)
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(toInsert)));
  yield* tx.mutate.teamMemberReadState
    .insertMany(Array.map(toInsert, ({ id }) => ({ id, ...readState, updatedAt: createdAt })))
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(toInsert)));
});

export const teamClientMutators = {
  create: defineEffectMutator(
    Schema.Struct({
      name: Schema.Trim.pipe(Schema.nonEmptyString()),
      slug: Schema.Trim.pipe(Schema.nonEmptyString()),
      emoji: Schema.Trim.pipe(Schema.nonEmptyString()),
      id: Cuid2Schema,
      teamMemberId: Cuid2Schema,
      visibility: Schema.Literal("public", "private"),
      external: Schema.optional(Schema.Boolean),
      slugSuffixes: Schema.optional(CircleSlugSuffixesSchema),
      kind: Schema.optional(TeamKindSchema),
      createdAt: Schema.Int,
    }),
    Effect.fn("team.create.client")(function* ({
      args: {
        name,
        slug: requestedSlug,
        slugSuffixes,
        emoji,
        id: teamId,
        teamMemberId,
        visibility,
        external = false,
        kind = "chat",
        createdAt,
      },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;

      yield* lockOrganizationRow(orgId).pipe(Effect.when(() => !slugSuffixes));

      const slug = yield* Option.match(Option.fromNullable(slugSuffixes), {
        onSome: (suffixes) => freeCircleSlug({ slug: requestedSlug, suffixes, orgId }),
        onNone: () => Effect.succeed(requestedSlug),
      });

      yield* Effect.fail(
        new InvalidArgumentException({
          message: "This slug is reserved",
          argumentName: "slug",
        }),
      ).pipe(Effect.when(() => isReservedCircleSlug(slug)));

      const existingTeam = yield* tx
        .run(builder.team.where("slug", "=", slug).where("orgId", "=", orgId).one())
        .pipe(Effect.map(Option.fromNullable));

      yield* Effect.fail(
        new AlreadyExistsException({
          message: "Team with this slug already exists",
          entityName: "team",
        }),
      ).pipe(Effect.when(() => Option.isSome(existingTeam)));

      yield* tx.mutate.team.insert({
        id: teamId,
        name,
        createdAt,
        slug,
        emoji,
        orgId,
        visibility,
        joinPolicy: "open",
        external,
        ...LEGACY_TEAM_INSERT_DEFAULTS,
        kind,
      });
      yield* tx.mutate.teamHead.insert({
        id: teamId,
        postCount: 0,
        eventCount: 0,
        createdAt,
        updatedAt: createdAt,
      });

      yield* tx.mutate.teamMember.insert({
        id: teamMemberId,
        teamId,
        memberId,
        role: "owner",
        disabled: false,
        notificationMode: "all",
        chatNotificationMode: "conversations",
        joinedAt: createdAt,
        createdAt,
        updatedAt: createdAt,
      });
      yield* tx.mutate.teamMemberReadState.insert({
        id: teamMemberId,
        chatReadEntryId: initialChatReadEntryId({ latestStreamEntryId: null, at: createdAt }),
        updatedAt: createdAt,
      });

      yield* provisionTeamMembersForEveryone({ teamId, orgId, createdAt }).pipe(
        Effect.when(() => visibility === "public"),
      );
    }),
  ),
  updateDescription: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      description: CircleDescriptionSchema,
    }),
    Effect.fn("team.updateDescription.client")(function* ({ args: { id, description }, ctx }) {
      const tx = yield* TransactionService;

      yield* findLockedAccessibleTeamById({ teamId: id, ctx, access: "admin" });

      yield* tx.mutate.team.update({
        id,
        description: description || null,
      });
    }),
  ),
  updateEmoji: defineEffectMutator(
    UpdateCircleEmojiArgsSchema,
    Effect.fn("team.updateEmoji.client")(function* ({ args: { id, emoji }, ctx }) {
      const tx = yield* TransactionService;

      const team = yield* findLockedAccessibleTeamById({ teamId: id, ctx, access: "admin" });

      yield* tx.mutate.team.update({ id, emoji }).pipe(Effect.when(() => team.emoji !== emoji));

      return { previousEmoji: team.emoji };
    }),
  ),
  delete: defineEffectMutator(
    Schema.Struct({
      slug: Schema.String,
    }),
    Effect.fn("team.delete.client")(function* ({ args: { slug }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const team = yield* findLockedAccessibleTeamBySlug({
        teamSlug: slug,
        ctx,
        access: "admin",
      });

      if (isEveryoneCircle(team)) {
        return yield* new EveryoneCircleException({
          message: "Everyone in the workspace is in this circle, so it can't be deleted",
        });
      }

      const circleEmoji = yield* tx.run(
        builder.customEmoji.where("teamId", "=", team.id).where("deletedAt", "IS", null),
      );
      const removedEmoji = Array.map(circleEmoji, ({ id }) => ({
        id,
        deletedAt: now,
        activeName: null,
        updatedAt: now,
      }));

      const circleEmojiAliases = yield* Effect.if(Array.isNonEmptyReadonlyArray(circleEmoji), {
        onTrue: () =>
          tx.run(
            builder.customEmojiAlias.where(
              "customEmojiId",
              "IN",
              Array.map(circleEmoji, ({ id }) => id),
            ),
          ),
        onFalse: () => Effect.succeed(Array.empty()),
      });
      const removedAliases = Array.map(circleEmojiAliases, ({ id }) => ({ id }));

      yield* tx.mutate.customEmojiAlias
        .deleteMany(removedAliases)
        .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(removedAliases)));
      yield* tx.mutate.customEmoji
        .updateMany(removedEmoji)
        .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(removedEmoji)));
      yield* logCircleTombstones(team.id);
      yield* tx.mutate.team.delete({
        id: team.id,
      });
    }),
  ),
  transitionToPrivate: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("team.transitionToPrivate.client")(function* ({ args: { id: teamId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const team = yield* findLockedAccessibleTeamById({ teamId, ctx, access: "admin" });

      if (isEveryoneCircle(team)) {
        return yield* new EveryoneCircleException({
          message: "Everyone in the workspace is in this circle, so it stays public",
        });
      }

      const nonAdminNonOwnerMembers = yield* tx.run(
        builder.teamMember.where("teamId", "=", teamId).where("role", "NOT IN", ["owner", "admin"]),
      );

      const nonAdminNonOwnerMemberIds = pipe(
        nonAdminNonOwnerMembers,
        Array.map(({ id }) => id),
      );

      yield* tx.mutate.teamMember.updateMany(
        pipe(
          nonAdminNonOwnerMemberIds,
          Array.map((id) => ({
            id,
            disabled: true,
            pinPosition: null,
            updatedAt: now,
          })),
        ),
      );

      yield* tx.mutate.team.update({
        id: teamId,
        visibility: "private",
        joinPolicy: "open",
      });
    }),
  ),
  setJoinPolicy: defineEffectMutator(
    Schema.Struct({
      teamId: Cuid2Schema,
      joinPolicy: SettableCircleJoinPolicySchema,
    }),
    Effect.fn("team.setJoinPolicy.client")(function* ({ args: { teamId, joinPolicy }, ctx }) {
      const tx = yield* TransactionService;

      const team = yield* findLockedAccessibleTeamById({ teamId, ctx, access: "admin" });

      if (team.joinPolicy === "everyone") {
        return yield* new EveryoneCircleException({
          message: "Everyone in the workspace is already in this circle",
        });
      }
      if (team.visibility !== "public") {
        return yield* new NotAllowedException({
          message: "Only public circles can be joined by new members",
        });
      }

      yield* tx.mutate.team
        .update({ id: teamId, joinPolicy })
        .pipe(Effect.when(() => team.joinPolicy !== joinPolicy));

      return { teamId, joinPolicy, previousPolicy: team.joinPolicy };
    }),
  ),
  setCircleAgentLevel: defineEffectMutator(
    SetCircleAgentLevelArgsSchema,
    Effect.fn("team.setCircleAgentLevel.client")(function* ({ args: { teamId, level }, ctx }) {
      const tx = yield* TransactionService;

      const team = yield* findLockedAccessibleTeamById({ teamId, ctx, access: "admin" }).pipe(
        Effect.catchTag("NoSuchElementException", () =>
          Effect.fail(
            new NotAllowedException({
              message: "Only circle admins can change how Reintersect joins in here",
            }),
          ),
        ),
      );
      const peer = yield* tx.run(peerForTeam(teamId)(builder.teamConnectionPeer).one());

      if (team.external || peer !== undefined) {
        return yield* new NotAllowedException({
          message: "Reintersect only answers mentions in shared and external circles",
        });
      }

      const previousLevel = team.agentLevel ?? null;

      yield* tx.mutate.team
        .update({ id: teamId, agentLevel: level })
        .pipe(Effect.when(() => previousLevel !== level));

      return { teamId, level, previousLevel };
    }),
  ),
  setKind: defineEffectMutator(
    SetCircleKindArgsSchema,
    Effect.fn("team.setKind.client")(function* ({ args: { teamId, kind }, ctx }) {
      const tx = yield* TransactionService;

      const team = yield* findLockedAccessibleTeamById({ teamId, ctx, access: "admin" });
      const connected = yield* tx.run(
        withConnectionPeers(builder.team.where("id", "=", teamId)).one(),
      );

      const conflict = pipe(
        Option.fromNullable(connected),
        Option.flatMap(connectionKindLock),
        Option.filter((required) => required !== kind),
      );

      if (Option.isSome(conflict)) {
        return yield* new CircleKindLockedByConnectionError({
          teamId,
          requiredKind: conflict.value,
          message: CONNECTION_KIND_LOCK_MESSAGES[conflict.value],
        });
      }

      yield* tx.mutate.team
        .update({ id: teamId, kind })
        .pipe(Effect.when(() => team.kind !== kind));

      return { teamId, kind, previousKind: team.kind };
    }),
  ),
  transitionToPublic: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      createdAt: Schema.Int,
    }),
    Effect.fn("team.transitionToPublic.client")(function* ({
      args: { id: teamId, createdAt },
      ctx,
    }) {
      const tx = yield* TransactionService;

      yield* findLockedAccessibleTeamById({ teamId, ctx, access: "admin" });

      yield* provisionTeamMembersForEveryone({ teamId, orgId: ctx.orgId, createdAt });

      yield* tx.mutate.team.update({
        id: teamId,
        visibility: "public",
      });
    }),
  ),
};
