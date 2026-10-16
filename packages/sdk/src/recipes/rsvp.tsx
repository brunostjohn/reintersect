import type { BlockPresentation } from "#app/blockTypes";
import type { RsvpLabels } from "./rsvpParts";
import { defineAction } from "#app/action";
import { defineBlock } from "#app/block";
import { decodingSchema } from "#effect/schema";
import {
  closeRsvp,
  RSVP_INITIAL_STATE,
  RSVP_LABELS,
  RsvpPropsSchema,
  RsvpStateSchema,
  RsvpView,
  rsvpInputs,
  tallyRsvp,
} from "./rsvpParts";

export type { RsvpLabels, RsvpProps, RsvpState, RsvpViewProps } from "./rsvpParts";
export {
  closeRsvp,
  RSVP_CHOICES,
  RSVP_INITIAL_STATE,
  RSVP_LABELS,
  RsvpPropsSchema,
  RsvpStateSchema,
  RsvpView,
  rsvpInputs,
  tallyRsvp,
} from "./rsvpParts";

export interface RsvpOptions<Type extends string> extends BlockPresentation {
  readonly type: Type;
  readonly labels?: Partial<RsvpLabels>;
}

export const rsvp = <const Type extends string>(options: RsvpOptions<Type>) => {
  const { labels: overrides, type, ...presentation } = options;
  const labels = { ...RSVP_LABELS, ...overrides };
  const state = decodingSchema(RsvpStateSchema);

  const tally = defineAction("tally", { state, agent: false }, ({ tallies }) => tallyRsvp(tallies));
  const close = defineAction(
    "close",
    { state, destructive: true, description: "Close RSVPs and post the headcount" },
    ({ tallies }) => closeRsvp(tallies, labels),
  );

  return defineBlock({
    title: "RSVP",
    icon: "calendar",
    insertable: true,
    ...presentation,
    type,
    props: decodingSchema(RsvpPropsSchema),
    state,
    initialState: RSVP_INITIAL_STATE,
    inputs: rsvpInputs(),
    actions: { tally, close },
  }).render((props, context) => (
    <RsvpView
      props={props}
      state={context.state}
      input={context.inputs.rsvp}
      actions={context.actions}
      labels={labels}
    />
  ));
};
