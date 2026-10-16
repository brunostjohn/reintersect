import type { AppCommandOptionValues, AppInvocationSurface } from "@reintersect/effect/services";
import type { InvocationActor } from "./types";
import {
  AnalyticsService,
  AppInteractiveDeliveries,
  AppInvocationRejectedError,
  createAppInvocation,
  declaredAppCommand,
  mintAppInvocationToken,
  recordAppCircleInvitations,
  resolveCommandOptions,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Fiber, Match, Option } from "effect";
import { warnDispatchFailure } from "./failures";
import { loadInvocationInstall } from "./install";
import { settleInvocation, streamsAnswers } from "./settle";
import { requireInvocationSurface } from "./surface";

export interface RunAppCommandOptions {
  readonly actor: InvocationActor;
  readonly installId: string;
  readonly command: string;
  readonly options: AppCommandOptionValues;
  readonly surface: AppInvocationSurface;
}

export const runAppCommand = Effect.fn("appInvocations.runCommand")(function* ({
  actor,
  installId,
  command,
  options,
  surface,
}: RunAppCommandOptions) {
  const deliveries = yield* AppInteractiveDeliveries;
  const analytics = yield* AnalyticsService;

  const install = yield* loadInvocationInstall({ actor, installId });
  const declaration = yield* Option.match(declaredAppCommand(install.manifest, command), {
    onNone: () => Effect.fail(new AppInvocationRejectedError({ reason: "unavailable" })),
    onSome: Effect.succeed,
  });
  const placement = yield* requireInvocationSurface({ actor, install, surface });
  const resolved = yield* resolveCommandOptions({
    command: declaration,
    submitted: options,
    organizationId: actor.orgId,
    invokerMemberId: actor.memberId,
  });

  yield* Effect.transposeMapOption(Option.fromNullable(placement.teamId), (circleId) =>
    recordAppCircleInvitations([{ installId: install.installId, circleId }]),
  );

  const { token, tokenHash } = yield* mintAppInvocationToken;
  const dispatch = Effect.gen(function* () {
    const { id: invocationId } = yield* createAppInvocation({
      data: {
        kind: "Command",
        name: command,
        appId: install.appId,
        installId: install.installId,
        organizationId: actor.orgId,
        invokerMemberId: actor.memberId,
        teamId: placement.teamId,
        postId: placement.postId,
        partnerMemberId: placement.partnerMemberId,
        options: resolved.values,
        optionsSummary: resolved.summary,
      },
      tokenHash,
    });
    const delivered = yield* deliveries
      .commandRun({
        installId: install.installId,
        actorMemberId: actor.memberId,
        data: {
          command,
          options: resolved.values,
          surface,
          invocationId,
          interactionToken: token,
        },
      })
      .pipe(Effect.either);
    const settled = yield* settleInvocation({
      invocation: {
        id: invocationId,
        kind: "Command",
        name: command,
        invokerMemberId: actor.memberId,
        teamId: placement.teamId,
        postId: placement.postId,
        partnerMemberId: placement.partnerMemberId,
        targetCommentId: null,
        targetMessageId: null,
      },
      install,
      delivered,
    });
    const session = analytics.forSubject({
      ...actor,
      ...(placement.teamId === null ? {} : { circleId: placement.teamId }),
    });
    const quietly = logAndIgnoreFailure({
      label: "Capturing an app command outcome failed",
      context: { invocationId },
    });

    const runProperties = { app_id: install.appId, command, command_surface: surface.kind };

    yield* Match.value(settled).pipe(
      Match.tagsExhaustive({
        Failed: ({ analyticsReason }) =>
          session.capture("app_command_failed", {
            app_id: install.appId,
            command,
            reason: analyticsReason,
          }),
        Deferred: ({ visibility, streaming }) =>
          session.capture("app_command_run", {
            ...runProperties,
            visibility: "deferred",
            deferred_visibility: visibility,
            streamed: streaming,
          }),
        Answered: ({ visibility, answer }) =>
          session.capture("app_command_run", {
            ...runProperties,
            visibility,
            streamed: streamsAnswers(answer),
          }),
        Superseded: () => Effect.void,
      }),
      quietly,
    );

    return { invocationId };
  });

  return yield* dispatch.pipe(
    Effect.tapErrorCause(warnDispatchFailure({ installId: install.installId, command })),
    Effect.forkDaemon,
    Effect.flatMap(Fiber.join),
  );
});
