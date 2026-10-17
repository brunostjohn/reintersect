import type { LiveSchema, UpdateValue } from "@reintersect/database/zero";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Clock, Effect, Option } from "effect";
import { builder } from "#builder";
import {
  type MemberPresenceRow,
  memberPresence,
  type TeamHeadRow,
  type TeamMemberReadStateRow,
  teamHead,
  teamMemberReadState,
} from "#helpers/index";
import { maxActivityId } from "#mutations/activity";
import {
  lockMemberRow,
  lockTeamHeadRow,
  lockTeamMemberReadStateRow,
  lockTeamMemberRow,
  lockTeamRow,
} from "#mutations/locking";

export type TeamHeadUpdate = Omit<
  UpdateValue<LiveSchema["tables"]["teamHead"]>,
  "createdAt" | "updatedAt"
>;

export type TeamMemberReadStateUpdate = Omit<
  UpdateValue<LiveSchema["tables"]["teamMemberReadState"]>,
  "updatedAt"
>;

export type MemberPresenceUpdate = Omit<
  UpdateValue<LiveSchema["tables"]["memberPresence"]>,
  "updatedAt"
>;

export interface AdvanceTeamHeadOptions {
  readonly teamId: string;
  readonly streamEntryId?: string;
  readonly activityId?: string;
}

export interface AdjustTeamHeadCountersOptions {
  readonly teamId: string;
  readonly postDelta: number;
  readonly eventDelta: number;
  readonly activityId?: string;
}

export interface AdvanceReadStateOptions {
  readonly teamMemberId: string;
  readonly chatReadEntryId?: string;
  readonly lastSeenActivityId?: string;
}

const advanced = (current: string | null, candidate: string | undefined) =>
  candidate === undefined ? current : (maxActivityId(current, candidate) ?? null);

const readTeamHead = Effect.fn("turnState.readTeamHead.client")(function* (teamId: string) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(builder.teamHead.where("id", "=", teamId).one())
    .pipe(Effect.map(Option.fromNullable));
});

const readTeamMemberReadState = Effect.fn("turnState.readTeamMemberReadState.client")(function* (
  teamMemberId: string,
) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(builder.teamMemberReadState.where("id", "=", teamMemberId).one())
    .pipe(Effect.map(Option.fromNullable));
});

const readMemberPresence = Effect.fn("turnState.readMemberPresence.client")(function* (
  memberId: string,
) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(builder.memberPresence.where("id", "=", memberId).one())
    .pipe(Effect.map(Option.fromNullable));
});

export const ensureTeamHead = Effect.fn("turnState.ensureTeamHead.client")(function* (
  teamId: string,
) {
  const tx = yield* TransactionService;

  yield* lockTeamHeadRow(teamId);

  const existing = yield* readTeamHead(teamId);

  if (Option.isSome(existing)) return existing;

  yield* lockTeamRow(teamId);
  yield* lockTeamHeadRow(teamId);

  const locked = yield* readTeamHead(teamId);

  if (Option.isSome(locked)) return locked;

  const team = yield* tx
    .run(builder.team.where("id", "=", teamId).one())
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(team)) return Option.none<TeamHeadRow>();

  const now = yield* Clock.currentTimeMillis;
  const head = {
    id: teamId,
    ...teamHead({ ...team.value, head: undefined }),
    createdAt: team.value.createdAt,
    updatedAt: now,
  };

  yield* tx.mutate.teamHead.insert(head);

  return Option.some<TeamHeadRow>(head);
});

export const advanceTeamHead = Effect.fn("turnState.advanceTeamHead.client")(function* ({
  teamId,
  streamEntryId,
  activityId,
}: AdvanceTeamHeadOptions) {
  const tx = yield* TransactionService;

  const now = yield* Clock.currentTimeMillis;
  const ensured = yield* ensureTeamHead(teamId);

  if (Option.isNone(ensured)) return false;

  const latestStreamEntryId = advanced(ensured.value.latestStreamEntryId, streamEntryId);
  const latestActivityId = advanced(ensured.value.latestActivityId, activityId);
  const streamEntryMoved = latestStreamEntryId !== ensured.value.latestStreamEntryId;
  const activityMoved = latestActivityId !== ensured.value.latestActivityId;
  const moved = streamEntryMoved || activityMoved;

  yield* tx.mutate.teamHead
    .update({
      id: teamId,
      ...(streamEntryMoved && { latestStreamEntryId }),
      ...(activityMoved && { latestActivityId }),
      updatedAt: now,
    })
    .pipe(Effect.when(() => moved));

  return moved;
});

export const adjustTeamHeadCounters = Effect.fn("turnState.adjustTeamHeadCounters.client")(
  function* ({ teamId, postDelta, eventDelta, activityId }: AdjustTeamHeadCountersOptions) {
    const tx = yield* TransactionService;

    const now = yield* Clock.currentTimeMillis;
    const ensured = yield* ensureTeamHead(teamId);
    const head = yield* ensured;
    const postCount = Math.max(0, head.postCount + postDelta);
    const eventCount = Math.max(0, head.eventCount + eventDelta);
    const latestActivityId = advanced(head.latestActivityId, activityId);
    const moved =
      postCount !== head.postCount ||
      eventCount !== head.eventCount ||
      latestActivityId !== head.latestActivityId;

    yield* tx.mutate.teamHead
      .update({ id: teamId, postCount, eventCount, latestActivityId, updatedAt: now })
      .pipe(Effect.when(() => moved));

    return moved;
  },
);

export const updateTeamHead = Effect.fn("turnState.updateTeamHead.client")(function* (
  update: TeamHeadUpdate,
) {
  const tx = yield* TransactionService;

  const now = yield* Clock.currentTimeMillis;

  yield* ensureTeamHead(update.id);
  yield* tx.mutate.teamHead.update({ ...update, updatedAt: now });
});

export const ensureTeamMemberReadState = Effect.fn("turnState.ensureTeamMemberReadState.client")(
  function* (teamMemberId: string) {
    const tx = yield* TransactionService;

    yield* lockTeamMemberReadStateRow(teamMemberId);

    const existing = yield* readTeamMemberReadState(teamMemberId);

    if (Option.isSome(existing)) return existing;

    yield* lockTeamMemberRow(teamMemberId);
    yield* lockTeamMemberReadStateRow(teamMemberId);

    const locked = yield* readTeamMemberReadState(teamMemberId);

    if (Option.isSome(locked)) return locked;

    const membership = yield* tx
      .run(builder.teamMember.where("id", "=", teamMemberId).one())
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(membership)) return Option.none<TeamMemberReadStateRow>();

    const readState = {
      id: teamMemberId,
      ...teamMemberReadState({ ...membership.value, readState: undefined }),
      updatedAt: membership.value.updatedAt,
    };

    yield* tx.mutate.teamMemberReadState.insert(readState);

    return Option.some<TeamMemberReadStateRow>(readState);
  },
);

export const advanceReadState = Effect.fn("turnState.advanceReadState.client")(function* ({
  teamMemberId,
  chatReadEntryId,
  lastSeenActivityId,
}: AdvanceReadStateOptions) {
  const tx = yield* TransactionService;

  const now = yield* Clock.currentTimeMillis;
  const ensured = yield* ensureTeamMemberReadState(teamMemberId);

  if (Option.isNone(ensured)) return false;

  const nextChatReadEntryId = advanced(ensured.value.chatReadEntryId, chatReadEntryId);
  const nextLastSeenActivityId = advanced(ensured.value.lastSeenActivityId, lastSeenActivityId);
  const moved =
    nextChatReadEntryId !== ensured.value.chatReadEntryId ||
    nextLastSeenActivityId !== ensured.value.lastSeenActivityId;

  yield* tx.mutate.teamMemberReadState
    .update({
      id: teamMemberId,
      chatReadEntryId: nextChatReadEntryId,
      lastSeenActivityId: nextLastSeenActivityId,
      updatedAt: now,
    })
    .pipe(Effect.when(() => moved));

  return moved;
});

export const updateTeamMemberReadState = Effect.fn("turnState.updateTeamMemberReadState.client")(
  function* (update: TeamMemberReadStateUpdate) {
    const tx = yield* TransactionService;

    const now = yield* Clock.currentTimeMillis;

    yield* ensureTeamMemberReadState(update.id);
    yield* tx.mutate.teamMemberReadState.update({ ...update, updatedAt: now });
  },
);

export const ensureMemberPresence = Effect.fn("turnState.ensureMemberPresence.client")(function* (
  memberId: string,
) {
  const tx = yield* TransactionService;

  const existing = yield* readMemberPresence(memberId);

  if (Option.isSome(existing)) return existing;

  yield* lockMemberRow(memberId);

  const locked = yield* readMemberPresence(memberId);

  if (Option.isSome(locked)) return locked;

  const member = yield* tx
    .run(builder.member.where("id", "=", memberId).one())
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(member)) return Option.none<MemberPresenceRow>();

  const presence = {
    id: memberId,
    ...memberPresence({ ...member.value, presence: undefined }),
    updatedAt: member.value.updatedAt,
  };

  yield* tx.mutate.memberPresence.insert(presence);

  return Option.some<MemberPresenceRow>(presence);
});

export const updateMemberPresence = Effect.fn("turnState.updateMemberPresence.client")(function* (
  update: MemberPresenceUpdate,
) {
  const tx = yield* TransactionService;

  const now = yield* Clock.currentTimeMillis;

  yield* ensureMemberPresence(update.id);
  yield* tx.mutate.memberPresence.update({ ...update, updatedAt: now });
});
