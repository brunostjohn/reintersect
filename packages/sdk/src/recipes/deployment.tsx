import type { BlockPresentation } from "#app/blockTypes";
import type { DeploymentLabels } from "./deploymentParts";
import { defineAction } from "#app/action";
import { defineBlock } from "#app/block";
import { decodingSchema } from "#effect/schema";
import {
  cancelDeployment,
  DEPLOYMENT_INITIAL_STATE,
  DEPLOYMENT_LABELS,
  DeploymentPropsSchema,
  DeploymentStateSchema,
  DeploymentView,
  retryDeployment,
} from "./deploymentParts";

export type {
  DeploymentLabels,
  DeploymentProps,
  DeploymentState,
  DeploymentStatus,
  DeploymentViewProps,
} from "./deploymentParts";
export {
  cancelDeployment,
  DEPLOYMENT_INITIAL_STATE,
  DEPLOYMENT_LABELS,
  DeploymentPropsSchema,
  DeploymentStateSchema,
  DeploymentStepSchema,
  DeploymentStepStateSchema,
  DeploymentView,
  retryDeployment,
} from "./deploymentParts";

export interface DeploymentOptions<Type extends string> extends BlockPresentation {
  readonly type: Type;
  readonly labels?: Partial<DeploymentLabels>;
}

export const deployment = <const Type extends string>(options: DeploymentOptions<Type>) => {
  const { labels: overrides, type, ...presentation } = options;
  const labels = { ...DEPLOYMENT_LABELS, ...overrides };
  const state = decodingSchema(DeploymentStateSchema);

  const cancel = defineAction(
    "cancel",
    { state, destructive: true, description: "Cancel the deployment" },
    ({ state: current }) => cancelDeployment(current),
  );
  const retry = defineAction(
    "retry",
    { state, description: "Queue the deployment again" },
    ({ state: current }) => retryDeployment(current),
  );

  return defineBlock({
    title: "Deployment",
    icon: "rocket",
    ...presentation,
    type,
    props: decodingSchema(DeploymentPropsSchema),
    state,
    initialState: DEPLOYMENT_INITIAL_STATE,
    actions: { cancel, retry },
  }).render((props, context) => (
    <DeploymentView props={props} state={context.state} actions={context.actions} labels={labels} />
  ));
};
