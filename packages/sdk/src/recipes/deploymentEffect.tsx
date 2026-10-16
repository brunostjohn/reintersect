import type { BlockPresentation } from "#app/blockTypes";
import type { DeploymentLabels } from "./deploymentParts";
import { Effect } from "effect";
import { defineAction } from "#effect/action";
import { defineBlock } from "#effect/block";
import {
  cancelDeployment,
  DEPLOYMENT_INITIAL_STATE,
  DEPLOYMENT_LABELS,
  DeploymentPropsSchema,
  DeploymentStateSchema,
  DeploymentView,
  retryDeployment,
} from "./deploymentParts";

export interface EffectDeploymentOptions<Type extends string> extends BlockPresentation {
  readonly type: Type;
  readonly labels?: Partial<DeploymentLabels>;
}

export const deployment = <const Type extends string>(options: EffectDeploymentOptions<Type>) => {
  const { labels: overrides, type, ...presentation } = options;
  const labels = { ...DEPLOYMENT_LABELS, ...overrides };
  const state = DeploymentStateSchema;

  const cancel = defineAction(
    "cancel",
    { state, destructive: true, description: "Cancel the deployment" },
    ({ state: current }) => Effect.succeed(cancelDeployment(current)),
  );
  const retry = defineAction(
    "retry",
    { state, description: "Queue the deployment again" },
    ({ state: current }) => Effect.succeed(retryDeployment(current)),
  );

  return defineBlock({
    title: "Deployment",
    icon: "rocket",
    ...presentation,
    type,
    props: DeploymentPropsSchema,
    state,
    initialState: DEPLOYMENT_INITIAL_STATE,
    actions: { cancel, retry },
  }).render((props, context) => (
    <DeploymentView props={props} state={context.state} actions={context.actions} labels={labels} />
  ));
};
