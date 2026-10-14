import type { Call, TeamRole } from "@reintersect/database/generatedClient";
import type { CallTiming } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import {
  CallAccessDeniedError,
  CallGuestNameInvalidError,
  type CallGuestNameInvalidReason,
  CallNotFoundError,
} from "#errors/index";
import { userDisplayName } from "#utils/userDisplayName";
import { CALL_GUEST_NAME_MAX_LENGTH, CALL_JOIN_WINDOW_MS } from "./constants";
import { requireRow } from "./rows";
import { isDmCall, isDmCallMember } from "./scope";

const WHITESPACE_RUN = /\s+/g;
const NOT_PRINTABLE = /[\p{Cc}\p{Co}\p{Cs}\p{Cn}​-‏‪-‮⁠-⁩﻿]/u;
const URL_LIKE =
  /(?:[a-z][a-z0-9+.-]*:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|io|co|app|dev|ai|xyz|ly|me|gg|link|info|biz|ru|cn|tk|to|sh)\b)/i;

const GUEST_NAME_RULES: ReadonlyArray<
  readonly [CallGuestNameInvalidReason, (name: string) => boolean]
> = [
  ["empty", (name) => name.length === 0],
  ["tooLong", (name) => [...name].length > CALL_GUEST_NAME_MAX_LENGTH],
  ["notPrintable", (name) => NOT_PRINTABLE.test(name)],
  ["url", (name) => URL_LIKE.test(name)],
];

export interface LoadCallForMemberOptions {
  readonly callId: string;
  readonly memberId: string;
  readonly organizationId: string;
}

export const loadCallForMember = Effect.fn("calls.loadCallForMember")(function* ({
  callId,
  memberId,
  organizationId,
}: LoadCallForMemberOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "call.id": callId, "member.id": memberId });

  const call = yield* db.call
    .findFirst({ where: { id: callId, organizationId }, include: { post: true, team: true } })
    .pipe(requireRow(() => new CallNotFoundError({ callId })));
  const notMember = () => new CallAccessDeniedError({ callId, reason: "notMember" });
  const teamRole = yield* Option.match(Option.fromNullable(call.teamId), {
    onNone: () =>
      db.member
        .findFirst({
          where: { id: memberId, organizationId, deactivated: false },
          select: { id: true },
        })
        .pipe(
          requireRow(notMember),
          Effect.filterOrFail(() => isDmCallMember({ call, memberId }), notMember),
          Effect.as<TeamRole | null>(null),
        ),
    onSome: (teamId) =>
      db.teamMember
        .findFirst({
          where: {
            teamId,
            memberId,
            disabled: false,
            member: { deactivated: false, organizationId },
          },
          select: { role: true },
        })
        .pipe(
          requireRow(notMember),
          Effect.map(({ role }): TeamRole | null => role),
        ),
  });

  return { call, teamRole };
});

export interface CanEndCallOptions {
  readonly call: Pick<Call, "createdById" | "teamId" | "dmMemberAId" | "dmMemberBId">;
  readonly memberId: string;
  readonly teamRole: TeamRole | null;
}

export const canEndCall = ({ call, memberId, teamRole }: CanEndCallOptions) =>
  isDmCall(call)
    ? isDmCallMember({ call, memberId })
    : call.createdById === memberId || teamRole === "owner" || teamRole === "admin";

export interface CallTimingOptions {
  readonly call: CallTiming;
  readonly nowMs: number;
}

export const joinWindowOpen = ({ call, nowMs }: CallTimingOptions) =>
  Option.match(Option.fromNullable(call.scheduledFor), {
    onNone: () => true,
    onSome: (scheduledFor) => nowMs >= scheduledFor.getTime() - CALL_JOIN_WINDOW_MS,
  });

export const normalizeGuestName = (name: string) =>
  name.normalize("NFC").replace(WHITESPACE_RUN, " ").trim();

export const validateGuestName = (name: string) => {
  const normalized = normalizeGuestName(name);

  return pipe(
    GUEST_NAME_RULES,
    Array.findFirst(([, violates]) => violates(normalized)),
    Option.match({
      onNone: () => Effect.succeed(normalized),
      onSome: ([reason]) => Effect.fail(new CallGuestNameInvalidError({ reason })),
    }),
  );
};

const nameKey = (name: string) => normalizeGuestName(name).toLowerCase();

export interface RefuseMemberGuestNameOptions {
  readonly call: Pick<Call, "teamId" | "createdById">;
  readonly guestName: string;
}

export const refuseMemberGuestName = Effect.fn("calls.refuseMemberGuestName")(function* ({
  call,
  guestName,
}: RefuseMemberGuestNameOptions) {
  const db = yield* PrismaService;

  const members = yield* db.member.findMany({
    where: {
      OR: [
        { id: call.createdById },
        ...Option.toArray(
          Option.map(Option.fromNullable(call.teamId), (teamId) => ({
            deactivated: false,
            teamMember: { some: { teamId, disabled: false } },
          })),
        ),
      ],
    },
    select: { user: { select: { name: true, firstName: true, lastName: true } } },
  });
  const guestKey = nameKey(guestName);

  if (Array.some(members, ({ user }) => nameKey(userDisplayName(user)) === guestKey)) {
    return yield* new CallGuestNameInvalidError({ reason: "taken" });
  }
});
