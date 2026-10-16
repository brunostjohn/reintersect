import type { BlockPresentation } from "#app/blockTypes";
import type { IncidentLabels } from "./incidentParts";
import { defineAction } from "#app/action";
import { defineBlock } from "#app/block";
import { decodingSchema } from "#effect/schema";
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

export * from "./incidentParts";
export * from "./incidentView";

export interface IncidentOptions<Type extends string> extends BlockPresentation {
  readonly type: Type;
  readonly labels?: Partial<IncidentLabels>;
}

export const incident = <const Type extends string>(options: IncidentOptions<Type>) => {
  const { labels: overrides, type, ...presentation } = options;
  const labels = { ...INCIDENT_LABELS, ...overrides };
  const state = decodingSchema(IncidentStateSchema);

  const advance = defineAction(
    "advance",
    {
      args: decodingSchema(IncidentAdvanceSchema),
      state,
      description: "Move the incident to its next phase",
    },
    ({ actor, args, state: current }) =>
      advanceIncident({ state: current, actor, labels }, args.phase),
  );
  const postUpdate = defineAction(
    "post-update",
    {
      input: decodingSchema(IncidentUpdateInputSchema),
      state,
      description: "Post a status update",
    },
    ({ actor, input, state: current }) =>
      postIncidentUpdate({ state: current, actor, labels }, input.text),
  );
  const resolve = defineAction(
    "resolve",
    { state, destructive: true, description: "Resolve the incident" },
    ({ actor, state: current }) => resolveIncident({ state: current, actor, labels }),
  );

  return defineBlock({
    title: "Incident",
    icon: "triangle-alert",
    insertable: true,
    ...presentation,
    type,
    props: decodingSchema(IncidentPropsSchema),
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
