import type { Prisma } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Schema } from "effect";
import { Audience, readableCircleWhere, ToolAudience } from "#ai/tools/audience";
import { withSafeToolFailure } from "#ai/tools/lib";
import { loadAgentCallRows } from "./records";

export class CallNotFoundError extends Schema.TaggedError<CallNotFoundError>()(
  "CallNotFoundError",
  { callId: Schema.String, guidance: Schema.String, message: Schema.String },
) {}

export const callsBetweenWhere = ([first, second]: readonly [string, string]) =>
  ({
    teamId: null,
    OR: [
      { dmMemberAId: first, dmMemberBId: second },
      { dmMemberAId: second, dmMemberBId: first },
    ],
  }) satisfies Prisma.CallWhereInput;

export const readableCallsWhere = Effect.gen(function* () {
  const user = yield* CurrentUser;
  const audience = yield* ToolAudience;

  const team = yield* readableCircleWhere(user);
  const inCircles = { organizationId: user.orgId, team } satisfies Prisma.CallWhereInput;

  return Audience.$match(audience, {
    Caller: (): Prisma.CallWhereInput => inCircles,
    Circle: (): Prisma.CallWhereInput => inCircles,
    Pair: ({ memberIds }): Prisma.CallWhereInput => ({
      organizationId: user.orgId,
      OR: [{ team }, callsBetweenWhere(memberIds)],
    }),
  });
});

export const findReadableCall = Effect.fn("ai.calls.findReadable")(function* (callId: string) {
  const access = yield* readableCallsWhere;

  const rows = yield* withSafeToolFailure(
    loadAgentCallRows({ where: { ...access, id: callId }, take: 1 }),
  );

  return yield* Array.match(rows, {
    onEmpty: () => {
      const guidance = `Call ${callId} was not found or is not readable here. Use a call id from GetCalls or a SearchReintersect call result.`;

      return Effect.fail(new CallNotFoundError({ callId, guidance, message: guidance }));
    },
    onNonEmpty: (found) => Effect.succeed(Array.headNonEmpty(found)),
  });
});
