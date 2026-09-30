import type { Prisma } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Schema } from "effect";
import { readableCircleWhere } from "#ai/tools/audience";
import { withSafeToolFailure } from "#ai/tools/lib";
import { loadAgentCallRows } from "./records";

export class CallNotFoundError extends Schema.TaggedError<CallNotFoundError>()(
  "CallNotFoundError",
  { callId: Schema.String, guidance: Schema.String, message: Schema.String },
) {}

export const readableCallsWhere = Effect.gen(function* () {
  const user = yield* CurrentUser;

  const team = yield* readableCircleWhere(user);

  return { organizationId: user.orgId, team } satisfies Prisma.CallWhereInput;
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
