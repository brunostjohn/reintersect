import type { AnalyticsService } from "@reintersect/effect/services";
import type { BackgroundJobs } from "#exports/services/backgroundJobs";
import type { Notifications } from "#exports/services/notifications";
import type { CreateCallAsMemberOptions } from "./callTypes";
import { defineEffectMutator } from "@reintersect/zero/effect/client";
import { CreateCallArgsSchema } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Cause, Effect, Layer, Predicate } from "effect";
import { createCallOnServer } from "#calls/createCall";
import { AgentCallNotScheduledError, CircleAgentCallCreation } from "./callTypes";
import { AgentWriteAccessLostError } from "./writeTypes";

export const CircleAgentCallCreatorLive = Layer.effect(
  CircleAgentCallCreation,
  Effect.gen(function* () {
    const zero = yield* ServerZero;
    const services = yield* Effect.context<BackgroundJobs | Notifications | AnalyticsService>();

    return CircleAgentCallCreation.of({
      createCall: Effect.fn("circleAgent.createCall")(function* ({
        args,
        member,
      }: CreateCallAsMemberOptions) {
        const { postId, callId } = args;
        const lost = new AgentWriteAccessLostError({ postId, memberId: member.memberId });

        yield* zero
          .runMutator(
            defineEffectMutator(CreateCallArgsSchema, (options) =>
              createCallOnServer({ ...options, source: "agent" }).pipe(Effect.provide(services)),
            ),
            { args, ctx: member },
          )
          .pipe(
            Effect.provide(services),
            Effect.catchAll((error) =>
              Effect.if(
                Cause.isNoSuchElementException(error) ||
                  Predicate.isTagged(error, "ConnectCircleReadOnlyError"),
                {
                  onTrue: () => Effect.fail(lost),
                  onFalse: () =>
                    Effect.logWarning("The circle agent could not schedule a call", {
                      cause: error,
                      postId,
                      callId,
                    }).pipe(
                      Effect.zipRight(
                        Effect.fail(new AgentCallNotScheduledError({ postId, callId })),
                      ),
                    ),
                },
              ),
            ),
          );
      }),
    });
  }),
);
