import type { OrgAndMember } from "#middleware/org/definition";
import { AppInvocationRejectedError } from "@reintersect/effect/services";
import { Effect, Schema } from "effect";
import { requireAppsAccess } from "#apps/registry/access";
import { runAppCommand } from "./command";
import { runAppMessageAction } from "./messageAction";
import { AppInvocationsRPC } from "./rpc";
import { shareAppInvocation } from "./share";

const actorOf = ({ member, user, org }: OrgAndMember) => ({
  memberId: member.id,
  userId: user.id,
  orgId: org.id,
});

const isRejection = Schema.is(AppInvocationRejectedError);

const toRejection = (operation: string) => (failure: { readonly _tag: string }) =>
  isRejection(failure)
    ? Effect.logInfo(`Rejected appInvocations.${operation}`, { reason: failure.reason }).pipe(
        Effect.andThen(Effect.fail(failure)),
      )
    : Effect.logWarning(`Failed appInvocations.${operation}`, { reason: failure._tag }).pipe(
        Effect.andThen(Effect.fail(new AppInvocationRejectedError({ reason: "unavailable" }))),
      );

export const AppInvocationsRPCLive = AppInvocationsRPC.toLayer({
  RunAppCommand: ({ installId, command, options, surface }) =>
    Effect.gen(function* () {
      const current = yield* requireAppsAccess;

      return yield* runAppCommand({
        actor: actorOf(current),
        installId,
        command,
        options,
        surface,
      }).pipe(Effect.catchAll(toRejection("runCommand")));
    }),
  RunAppMessageAction: ({ installId, actionId, target }) =>
    Effect.gen(function* () {
      const current = yield* requireAppsAccess;

      return yield* runAppMessageAction({
        actor: actorOf(current),
        installId,
        actionId,
        target,
      }).pipe(Effect.catchAll(toRejection("runMessageAction")));
    }),
  ShareAppInvocation: ({ invocationId }) =>
    Effect.gen(function* () {
      const current = yield* requireAppsAccess;

      return yield* shareAppInvocation({ actor: actorOf(current), invocationId }).pipe(
        Effect.catchAll(toRejection("share")),
      );
    }),
});
