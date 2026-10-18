import type { AppInvocationRejectedError } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { AppCommandRejectedException } from "@reintersect/zero/effect/errors";
import { appInvocationClientMutators, RunAppCommandArgsSchema } from "@reintersect/zero/mutations";
import { Effect } from "effect";
import { acceptAppCommand, dispatchAppCommand } from "#apps/invocations/command";
import { defineServerEffectMutator } from "#zero/effect/server";

const commandRejection = ({ reason, option }: AppInvocationRejectedError) =>
  new AppCommandRejectedException({ message: "The app can't run this command", reason, option });

export const appInvocationServerMutators = {
  runCommand: defineServerEffectMutator(
    RunAppCommandArgsSchema,
    Effect.fn("appInvocation.runCommand.server")(function* ({
      args: { id, installId, command, options, surface },
      ctx,
    }) {
      const actor = { memberId: ctx.memberId, userId: ctx.userId, orgId: ctx.orgId };

      const accepted = yield* acceptAppCommand({
        actor,
        installId,
        command,
        options,
        surface,
      }).pipe(
        Effect.catchTag("AppInvocationRejectedError", (rejection) =>
          Effect.fail(commandRejection(rejection)),
        ),
      );

      yield* appInvocationClientMutators.runCommand.effect({
        args: { id, installId, command, options: accepted.values, surface },
        ctx,
      });
      yield* defer(dispatchAppCommand({ actor, invocationId: id, command, surface, accepted }));
    }),
  ),
};
