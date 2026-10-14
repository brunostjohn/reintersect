import type { Call } from "@reintersect/database/generatedClient";
import type { CircleCallRelations } from "./types";
import { Effect, Match, Option } from "effect";
import { CallAccessDeniedError } from "#errors/index";

export const isDmCall = (call: Pick<Call, "teamId">) => call.teamId === null;

export const circleScopeOf = (call: Pick<Call, "teamId" | "postId">) =>
  Option.all({
    teamId: Option.fromNullable(call.teamId),
    postId: Option.fromNullable(call.postId),
  });

export const circleCallOf = <C extends CircleCallRelations>(call: C) =>
  Option.map(
    Option.all({
      teamId: Option.fromNullable(call.teamId),
      postId: Option.fromNullable(call.postId),
      team: Option.fromNullable(call.team),
      post: Option.fromNullable(call.post),
    }),
    (scope) => ({ ...call, ...scope }),
  );

const dmPairOf = (call: Pick<Call, "dmMemberAId" | "dmMemberBId">) =>
  Option.all({
    memberAId: Option.fromNullable(call.dmMemberAId),
    memberBId: Option.fromNullable(call.dmMemberBId),
  });

export interface DmCallMemberOptions {
  readonly call: Pick<Call, "dmMemberAId" | "dmMemberBId">;
  readonly memberId: string;
}

export const isDmCallMember = ({ call, memberId }: DmCallMemberOptions) =>
  call.dmMemberAId === memberId || call.dmMemberBId === memberId;

export const dmPartnerOf = ({ call, memberId }: DmCallMemberOptions) =>
  Option.flatMap(dmPairOf(call), ({ memberAId, memberBId }) =>
    Match.value(memberId).pipe(
      Match.when(memberAId, () => Option.some(memberBId)),
      Match.when(memberBId, () => Option.some(memberAId)),
      Match.orElse(() => Option.none<string>()),
    ),
  );

export const requireCircleScope = (call: Pick<Call, "id" | "teamId" | "postId">) =>
  Option.match(circleScopeOf(call), {
    onNone: () => Effect.fail(new CallAccessDeniedError({ callId: call.id, reason: "notAllowed" })),
    onSome: Effect.succeed,
  });
