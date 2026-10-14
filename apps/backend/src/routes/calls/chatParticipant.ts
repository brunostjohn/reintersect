import type { Paid } from "#middleware/index";
import { ensureParticipant, loadCallForMember, memberIdentity } from "@reintersect/effect/calls";
import { CallAccessDeniedError } from "@reintersect/effect/errors";
import { userDisplayName } from "@reintersect/effect/utils";
import { assertCircleWritableViaPrisma } from "@reintersect/zero/server";
import { Effect, Option } from "effect";

export interface LoadMemberChatParticipantOptions {
  readonly callId: string;
  readonly auth: Pick<Paid, "member" | "org" | "user">;
}

export const loadMemberChatParticipant = Effect.fn("calls.loadMemberChatParticipant")(function* ({
  callId,
  auth,
}: LoadMemberChatParticipantOptions) {
  const { call } = yield* loadCallForMember({
    callId,
    memberId: auth.member.id,
    organizationId: auth.org.id,
  });

  yield* Effect.transposeMapOption(Option.fromNullable(call.teamId), assertCircleWritableViaPrisma);

  const participant = yield* ensureParticipant({
    callId,
    identity: memberIdentity(auth.member.id),
    displayName: userDisplayName(auth.user),
  }).pipe(
    Effect.flatMap((found) =>
      Option.match(found, {
        onNone: () => Effect.fail(new CallAccessDeniedError({ callId, reason: "notAllowed" })),
        onSome: (row) => Effect.succeed(row),
      }),
    ),
  );

  return { call, participant };
});
