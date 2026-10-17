import type { Prisma } from "@reintersect/database";
import type { CircleScope, CircleSkipReason, OpenCircleOptions } from "#circleChat/types";
import { PrismaService } from "@reintersect/database";
import {
  connectedChatOrganizationIds,
  connectedChatRule,
  isChatCapableCircle,
  isStructuringFollower,
} from "@reintersect/database/circleChat";
import { CHAT_CAPABLE_PEER_SELECT } from "@reintersect/database/circleChat/prisma";
import { CIRCLE_CHAT_FLAG } from "@reintersect/effect/schema/circleChat";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Effect, Either, HashSet, Option } from "effect";
import { STRUCTURING_LOCK_PREFIX } from "#circleChat/constants";
import { evaluateOrganizationFlag } from "#memory/flag";

const FLAG_CONCURRENCY = 4;

const STRUCTURING_CIRCLE_SELECT = {
  id: true,
  orgId: true,
  kind: true,
  connectPeer: { select: CHAT_CAPABLE_PEER_SELECT },
} satisfies Prisma.TeamSelect;

type StructuringCircle = Prisma.TeamGetPayload<{ select: typeof STRUCTURING_CIRCLE_SELECT }>;

export const structuringLockId = (teamId: string) => `${STRUCTURING_LOCK_PREFIX}${teamId}`;

export const withCircleLock = <A, E, R>(teamId: string, effect: Effect.Effect<A, E, R>) =>
  Effect.scoped(
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const locked = yield* redis.synchronizedMutex(structuringLockId(teamId)).lock.pipe(
        Effect.as(true),
        Effect.catchTag("MutexLockAlreadyHeldError", () => Effect.succeed(false)),
      );

      if (!locked) return Option.none<A>();

      return Option.some(yield* effect);
    }),
  );

const chatSurfaceOff = (team: StructuringCircle, { work = "shared" }: OpenCircleOptions) => {
  if (team.kind !== "chat") return Option.some<CircleSkipReason>("posts_only");
  if (!isChatCapableCircle(team)) return Option.some<CircleSkipReason>("connected");
  if (work === "shared" && isStructuringFollower(team)) {
    return Option.some<CircleSkipReason>("follower");
  }

  return Option.none<CircleSkipReason>();
};

const flagOrganizationIds = (team: StructuringCircle) => [
  team.orgId,
  ...connectedChatOrganizationIds(team),
];

const chatEnabledFor = (team: StructuringCircle, enabledOrgIds: HashSet.HashSet<string>) =>
  HashSet.has(enabledOrgIds, team.orgId) &&
  connectedChatRule(
    Array.map(connectedChatOrganizationIds(team), (organizationId) =>
      HashSet.has(enabledOrgIds, organizationId),
    ),
  );

const enabledOrganizations = (organizationIds: ReadonlyArray<string>) =>
  Effect.filter(
    Array.dedupe(organizationIds),
    (organizationId) => evaluateOrganizationFlag({ flag: CIRCLE_CHAT_FLAG, organizationId }),
    { concurrency: FLAG_CONCURRENCY },
  ).pipe(Effect.map(HashSet.fromIterable));

const scopeOf = ({ id, orgId, kind }: StructuringCircle): CircleScope => ({
  teamId: id,
  organizationId: orgId,
  kind,
});

export const openCircle = Effect.fn("circleChat.place.openCircle")(function* (
  teamId: string,
  options: OpenCircleOptions = {},
) {
  const db = yield* PrismaService;

  const team = yield* db.team
    .findUnique({ where: { id: teamId }, select: STRUCTURING_CIRCLE_SELECT })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(team)) return Either.left<CircleSkipReason>("missing_circle");

  const off = chatSurfaceOff(team.value, options);

  if (Option.isSome(off)) return Either.left(off.value);

  const enabled = yield* enabledOrganizations(flagOrganizationIds(team.value));

  if (!chatEnabledFor(team.value, enabled)) return Either.left<CircleSkipReason>("flag_off");

  return Either.right(scopeOf(team.value));
});

export const openCircles = Effect.fn("circleChat.place.openCircles")(function* (
  teamIds: ReadonlyArray<string>,
  options: OpenCircleOptions = {},
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(teamIds)) return Array.empty<CircleScope>();

  const teams = yield* db.team.findMany({
    where: { id: { in: Array.dedupe(teamIds) } },
    select: STRUCTURING_CIRCLE_SELECT,
  });
  const chat = Array.filter(teams, (team) => Option.isNone(chatSurfaceOff(team, options)));
  const enabled = yield* enabledOrganizations(Array.flatMap(chat, flagOrganizationIds));

  return Array.filterMap(chat, (team) =>
    Option.liftPredicate(scopeOf(team), () => chatEnabledFor(team, enabled)),
  );
});
