import type { AppCommandOptionValues, AppInvocationSurface } from "@reintersect/effect/services";
import type { InvocationActor } from "./types";
import {
  AnalyticsService,
  AppInteractiveDeliveries,
  AppInvocationRejectedError,
  declaredAppCommand,
  issueAppInvocationToken,
  mintAppInvocationToken,
  recordAppCircleInvitations,
  resolveCommandOptions,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Match, Option } from "effect";
import { loadInvocationInstall } from "./install";
import { settleInvocation, streamsAnswers } from "./settle";
import { requireInvocationSurface } from "./surface";

export interface AcceptAppCommandOptions {
  readonly actor: InvocationActor;
  readonly installId: string;
  readonly command: string;
  readonly options: AppCommandOptionValues;
  readonly surface: AppInvocationSurface;
}

export const acceptAppCommand = Effect.fn("appInvocations.acceptCommand")(function* ({
  actor,
  installId,
  command,
  options,
  surface,
}: AcceptAppCommandOptions) {
  const install = yield* loadInvocationInstall({ actor, installId });
  const declaration = yield* Option.match(declaredAppCommand(install.manifest, command), {
    onNone: () => Effect.fail(new AppInvocationRejectedError({ reason: "unavailable" })),
    onSome: Effect.succeed,
  });
  const placement = yield* requireInvocationSurface({ actor, install, surface });
  const values = yield* resolveCommandOptions({
    command: declaration,
    submitted: options,
    organizationId: actor.orgId,
    invokerMemberId: actor.memberId,
  });

  return { install, placement, values };
});

export interface DispatchAppCommandOptions
  extends Pick<AcceptAppCommandOptions, "actor" | "command" | "surface"> {
  readonly invocationId: string;
  readonly accepted: Effect.Effect.Success<ReturnType<typeof acceptAppCommand>>;
}

export const dispatchAppCommand = Effect.fn("appInvocations.dispatchCommand")(function* ({
  actor,
  invocationId,
  command,
  surface,
  accepted: { install, placement, values },
}: DispatchAppCommandOptions) {
  const deliveries = yield* AppInteractiveDeliveries;
  const analytics = yield* AnalyticsService;

  yield* Effect.transposeMapOption(Option.fromNullable(placement.teamId), (circleId) =>
    recordAppCircleInvitations([{ installId: install.installId, circleId }]),
  );

  const { token, tokenHash } = yield* mintAppInvocationToken;

  yield* issueAppInvocationToken({ invocationId, tokenHash });

  const delivered = yield* deliveries
    .commandRun({
      installId: install.installId,
      actorMemberId: actor.memberId,
      data: { command, options: values, surface, invocationId, interactionToken: token },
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
});
