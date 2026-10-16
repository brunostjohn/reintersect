import type { BlockPresentation } from "#app/blockTypes";
import type { IncidentLabels } from "./incidentParts";
import { Effect } from "effect";
import { defineAction } from "#effect/action";
import { defineBlock } from "#effect/block";
import {
  advanceIncident,
  INCIDENT_INITIAL_STATE,
  INCIDENT_LABELS,
  IncidentAdvanceSchema,
  IncidentPropsSchema,
  IncidentStateSchema,
  IncidentUpdateInputSchema,
  postIncidentUpdate,
  resolveIncident,
} from "./incidentParts";
import { IncidentView } from "./incidentView";

export interface EffectIncidentOptions<Type extends string> extends BlockPresentation {
  readonly type: Type;
  readonly labels?: Partial<IncidentLabels>;
}

export const incident = <const Type extends string>(options: EffectIncidentOptions<Type>) => {
  const { labels: overrides, type, ...presentation } = options;
  const labels = { ...INCIDENT_LABELS, ...overrides };
  const state = IncidentStateSchema;

  const advance = defineAction(
    "advance",
    { args: IncidentAdvanceSchema, state, description: "Move the incident to its next phase" },
    ({ actor, args, state: current }) =>
      Effect.succeed(advanceIncident({ state: current, actor, labels }, args.phase)),
  );
  const postUpdate = defineAction(
    "post-update",
    { input: IncidentUpdateInputSchema, state, description: "Post a status update" },
    ({ actor, input, state: current }) =>
      Effect.succeed(postIncidentUpdate({ state: current, actor, labels }, input.text)),
  );
  const resolve = defineAction(
    "resolve",
    { state, destructive: true, description: "Resolve the incident" },
    ({ actor, state: current }) =>
      Effect.succeed(resolveIncident({ state: current, actor, labels })),
  );

  return defineBlock({
    title: "Incident",
    icon: "triangle-alert",
    insertable: true,
    ...presentation,
    type,
    props: IncidentPropsSchema,
    state,
    initialState: INCIDENT_INITIAL_STATE,
    sections: ["update"],
    actions: { advance, postUpdate, resolve },
  }).render((props, context) => (
    <IncidentView
      props={props}
      state={context.state}
      actions={context.actions}
      sections={context.sections}
      labels={labels}
    />
  ));
};
