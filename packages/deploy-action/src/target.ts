import type { DeployTarget, PreviewMode, WorkflowContext } from "./types";
import {
  REINTERSECT_APP_GITHUB_BRANCH_REF_PREFIX,
  REINTERSECT_APP_GITHUB_PRODUCTION_EVENTS,
  REINTERSECT_APP_GITHUB_TAG_REF_PREFIX,
} from "@reintersect/api/apps";
import { Array, Effect, Match, Option } from "effect";
import { ProductionDeployNotAllowedError } from "./errors";
import { describeManualPreview } from "./report";
import { ActionToolkit } from "./services";

const MANUAL_EVENT = "workflow_dispatch";

const isProductionRef = ({ ref, defaultBranch }: WorkflowContext) =>
  ref.startsWith(REINTERSECT_APP_GITHUB_TAG_REF_PREFIX) ||
  Option.exists(
    defaultBranch,
    (branch) => ref === `${REINTERSECT_APP_GITHUB_BRANCH_REF_PREFIX}${branch}`,
  );

export const resolveDeployTarget = Effect.fn("deployAction.resolveDeployTarget")(function* (
  preview: PreviewMode,
) {
  const toolkit = yield* ActionToolkit;

  const { context } = toolkit;
  const capable = Array.contains<string>(
    REINTERSECT_APP_GITHUB_PRODUCTION_EVENTS,
    context.eventName,
  );
  const autoPreview = Effect.when(
    toolkit.notice(describeManualPreview(context.ref)),
    () => context.eventName === MANUAL_EVENT,
  ).pipe(Effect.as<DeployTarget>("preview"));

  return yield* Match.value(preview).pipe(
    Match.when("true", () => Effect.succeed<DeployTarget>("preview")),
    Match.when("auto", () =>
      Effect.if(capable && isProductionRef(context), {
        onTrue: () => Effect.succeed<DeployTarget>("production"),
        onFalse: () => autoPreview,
      }),
    ),
    Match.when("false", () =>
      Effect.if(capable, {
        onTrue: () => Effect.succeed<DeployTarget>("production"),
        onFalse: () =>
          Effect.fail(new ProductionDeployNotAllowedError({ eventName: context.eventName })),
      }),
    ),
    Match.exhaustive,
  );
});
