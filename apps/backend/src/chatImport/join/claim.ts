import type { Headers as EffectHeaders } from "@effect/platform";
import type { DiscordJoin } from "./lookup";
import { KeyValueStore } from "@effect/platform";
import { AnalyticsService, buildScopedKey, RedisClientService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect, Option } from "effect";
import { assertCurrentBillableSubscriptionRow } from "#billing/currentBillableSubscription";
import { claimChatImportPeople } from "#chatImport/claim";
import { CurrentSessionAndUser } from "#middleware/auth/definition";
import { BetterAuth } from "#services/index";
import { ensureOrganizationMember, findActiveMembership } from "#workspaceDomains/ensureMember";
import { completeMemberJoin } from "#workspaceDomains/memberJoin";
import { loadDiscordJoin } from "./lookup";
import {
  discordAuthoredMessages,
  discordPersonCircles,
  resolveDiscordJoinPerson,
  resolveMemberDiscordPerson,
} from "./person";

const lastOrgKey = (userId: string) => `reintersect::{better-auth}::lastOrg::${userId}`;

const orgForUserKey = (organizationId: string, userId: string) =>
  `${buildScopedKey("reintersect::{orgForUser}")}::${organizationId}::${userId}`;

interface ClaimAsMemberOptions {
  readonly join: DiscordJoin;
  readonly memberId: string;
  readonly userId: string;
}

const claimAsMember = Effect.fn("chatImport.join.claimAsMember")(function* ({
  join,
  memberId,
  userId,
}: ClaimAsMemberOptions) {
  const person = yield* resolveMemberDiscordPerson({ join, userId }).pipe(
    Effect.catchTag("DiscordJoinNoDiscordAccountError", () => Effect.succeedNone),
  );

  if (Option.isNone(person)) return Option.none();

  const circles = yield* discordPersonCircles({
    importId: join.id,
    sourceUserId: person.value.sourceUserId,
  });

  yield* claimChatImportPeople({
    memberId,
    userId,
    people: { id: person.value.id },
    inviteStatus: "alreadyMember",
  });

  return Option.some({ memberId, personId: person.value.id, circles });
});

interface JoinAndClaimOptions {
  readonly join: DiscordJoin;
  readonly userId: string;
  readonly userEmail: string;
}

const joinAndClaim = Effect.fn("chatImport.join.joinAndClaim")(function* ({
  join,
  userId,
  userEmail,
}: JoinAndClaimOptions) {
  const { organizationId } = join;
  const person = yield* resolveDiscordJoinPerson({ join, userId });

  yield* assertCurrentBillableSubscriptionRow(organizationId);

  const circles = yield* discordPersonCircles({
    importId: join.id,
    sourceUserId: person.sourceUserId,
  });
  const { memberId } = yield* ensureOrganizationMember({ organizationId, role: "member", userId });

  yield* claimChatImportPeople({
    memberId,
    userId,
    people: { id: person.id },
    inviteStatus: "joined",
  });
  yield* completeMemberJoin({
    memberId,
    organizationId,
    userEmail,
    userId,
    teamIds: Array.getSomes(Array.map(circles, ({ teamId }) => teamId)),
    publicCircles: "skip",
  });

  return { memberId, personId: person.id, circles };
});

export interface ClaimDiscordJoinOptions {
  readonly token: string;
  readonly headers?: EffectHeaders.Headers;
}

export const claimDiscordJoin = Effect.fn("chatImport.join.claim")(function* ({
  token,
  headers,
}: ClaimDiscordJoinOptions) {
  const auth = yield* BetterAuth;
  const analytics = yield* AnalyticsService;
  const kv = yield* KeyValueStore.KeyValueStore;
  const redis = yield* RedisClientService;
  const { user } = yield* CurrentSessionAndUser;

  const join = yield* loadDiscordJoin(token);
  const { organizationId } = join;
  const landing = { organizationId, slug: join.organization.slug };
  const existing = yield* findActiveMembership({ organizationId, userId: user.id });
  const claimed = yield* Option.match(existing, {
    onSome: (activeMemberId) => claimAsMember({ join, memberId: activeMemberId, userId: user.id }),
    onNone: () =>
      joinAndClaim({ join, userId: user.id, userEmail: user.email }).pipe(Effect.map(Option.some)),
  });

  if (Option.isNone(claimed)) return landing;

  const { memberId, personId, circles } = claimed.value;

  yield* auth.organisation.setActive({ organizationId }, headers);
  yield* redis.set(lastOrgKey(user.id), organizationId).pipe(
    logAndIgnoreFailure({
      label: "Failed to remember the joined workspace for later sessions",
      context: { organizationId, userId: user.id },
    }),
  );
  yield* kv.remove(orgForUserKey(organizationId, user.id)).pipe(
    logAndIgnoreFailure({
      label: "Failed to clear the cached workspace membership",
      context: { organizationId, userId: user.id },
    }),
  );

  const messages = yield* discordAuthoredMessages({ importId: join.id, personId });

  yield* analytics
    .forSubject({ memberId, orgId: organizationId, userId: user.id })
    .capture("import_join_claimed", {
      import_id: join.id,
      provider: "discord",
      circles: circles.length,
      messages,
      already_member: Option.isSome(existing),
      $insert_id: `import-join-claimed-${join.id}-${memberId}`,
    });

  return landing;
});
