import type { IntegrationBlockActorKind } from "#services/analytics/types";
import type { IntegrationBlockActor } from "./access";
import type { IntegrationBlockActionResult } from "./apply";
import type { IntegrationBlockJsonObject } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { Array, Effect, Option } from "effect";
import { AnalyticsService } from "#services/analytics/index";
import { AppInteractiveDeliveries } from "#services/apps/delivery/interactive";
import { AppTokenIssuer } from "#services/apps/signing/tokenIssuer";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";
import { actionFailureReason, installAnalyticsKind } from "./analytics";
import { applyActionResult, readOnlyActionResult, rerenderAfterAction } from "./apply";
import { authorizeInvocation } from "./invocation";
import { sendBlockNotifications } from "./notify";
import { blockDataOf } from "./rerender";
import { loadBlockTallies } from "./tallies";
import { assertActionInput } from "./values";

export interface DispatchIntegrationBlockActionOptions {
  readonly blockId: string;
  readonly revision: number;
  readonly ref: string;
  readonly input: Option.Option<IntegrationBlockJsonObject>;
  readonly actor: IntegrationBlockActor;
  readonly actorKind: IntegrationBlockActorKind;
}

export interface DispatchCompletedOutcome {
  readonly status: "completed";
  readonly notice?: NonNullable<IntegrationBlockActionResult["notice"]>;
  readonly fieldErrors?: NonNullable<IntegrationBlockActionResult["fieldErrors"]>;
  readonly openUrl?: string;
}

const completedOutcome = ({
  notice,
  fieldErrors,
  openUrl,
}: IntegrationBlockActionResult): DispatchCompletedOutcome => ({
  status: "completed",
  ...(notice === undefined ? {} : { notice }),
  ...(fieldErrors === undefined ? {} : { fieldErrors }),
  ...(openUrl === undefined ? {} : { openUrl }),
});

export const dispatchIntegrationBlockAction = Effect.fn("integrationBlocks.dispatch")(function* ({
  blockId,
  revision,
  ref,
  input,
  actor,
  actorKind,
}: DispatchIntegrationBlockActionOptions) {
  const deliveries = yield* AppInteractiveDeliveries;
  const tokens = yield* AppTokenIssuer;
  const analytics = yield* AnalyticsService;

  const { block, action } = yield* authorizeInvocation({ blockId, revision, ref, actor });
  const session = analytics.sessionFromCtx(actor, { circleId: block.teamId ?? undefined });
  const subject = {
    app_id: block.appId,
    block_id: block.id,
    block_type: block.blockType,
    install_kind: installAnalyticsKind(block.install.kind),
    action_name: action.name,
    actor: actorKind,
  };

  return yield* Effect.gen(function* () {
    const { props, state, definition } = yield* blockDataOf(block);
    const declared = Array.findFirst(definition.actions, ({ name }) => name === action.name);

    yield* assertActionInput(declared, input);

    const tallies = yield* loadBlockTallies(block.id);
    const invocationId = yield* Effect.sync(createId);
    const { token } = yield* tokens.issueInteractionToken({
      installId: block.installId,
      appId: block.appId,
      workspaceId: block.organizationId,
      scopes: block.install.scopes,
      blockId: block.id,
      invocationId,
    });
    const delivered = yield* deliveries.blockAction({
      installId: block.installId,
      actorMemberId: actor.memberId,
      data: {
        block: { id: block.id, type: block.blockType, props, state, revision: block.revision },
        action,
        input: Option.getOrUndefined(input),
        tallies,
        invocationId,
        interactionToken: token,
      },
    });

    if (delivered._tag === "Deferred") {
      yield* session.capture("integration_block_action_committed", {
        ...subject,
        deferred: true,
        rendered: false,
        final: false,
      });

      return { status: "completed" } satisfies DispatchCompletedOutcome;
    }

    const result: IntegrationBlockActionResult = yield* Effect.if(
      Option.exists(declared, ({ hints }) => hints.readOnly),
      {
        onTrue: () =>
          readOnlyActionResult({
            blockId: block.id,
            action: action.name,
            result: delivered.result,
          }),
        onFalse: () => Effect.succeed(delivered.result),
      },
    );
    const applied = yield* applyActionResult(block, result);

    yield* session.capture("integration_block_action_committed", {
      ...subject,
      deferred: false,
      rendered: applied.rendered,
      final: applied.final,
    });
    yield* rerenderAfterAction(block.id, actor.memberId).pipe(
      Effect.catchAll((error) =>
        Effect.logWarning("Re-rendering after a block action failed", {
          blockId: block.id,
          reason: error._tag,
        }),
      ),
      Effect.when(() => applied.rerender),
    );
    yield* Effect.transposeMapOption(Option.fromNullable(result.notify), (notify) =>
      sendBlockNotifications(block, notify).pipe(
        logAndIgnoreFailure({
          label: "Sending block notifications failed",
          context: { blockId: block.id },
        }),
      ),
    );

    return completedOutcome(result);
  }).pipe(
    Effect.tapError((error) =>
      Option.match(actionFailureReason(error), {
        onNone: () => Effect.void,
        onSome: (reason) =>
          session.capture("integration_block_action_failed", { ...subject, reason }),
      }),
    ),
  );
});

export interface SearchIntegrationBlockOptionsOptions {
  readonly blockId: string;
  readonly revision: number;
  readonly ref: string;
  readonly query: string;
  readonly actor: IntegrationBlockActor;
}

export const searchIntegrationBlockOptions = Effect.fn("integrationBlocks.searchOptions")(
  function* ({ blockId, revision, ref, query, actor }: SearchIntegrationBlockOptionsOptions) {
    const deliveries = yield* AppInteractiveDeliveries;

    const { block, action } = yield* authorizeInvocation({ blockId, revision, ref, actor });
    const { props, state } = yield* blockDataOf(block);
    const { result } = yield* deliveries.selectSearch({
      installId: block.installId,
      actorMemberId: actor.memberId,
      data: {
        block: { id: block.id, type: block.blockType, props, state, revision: block.revision },
        action,
        query,
      },
    });

    return result.options;
  },
);
