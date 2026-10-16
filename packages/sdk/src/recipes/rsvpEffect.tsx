import type { BlockPresentation } from "#app/blockTypes";
import type { RsvpLabels } from "./rsvpParts";
import { Effect } from "effect";
import { defineAction } from "#effect/action";
import { defineBlock } from "#effect/block";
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

export interface EffectRsvpOptions<Type extends string> extends BlockPresentation {
  readonly type: Type;
  readonly labels?: Partial<RsvpLabels>;
}

export const rsvp = <const Type extends string>(options: EffectRsvpOptions<Type>) => {
  const { labels: overrides, type, ...presentation } = options;
  const labels = { ...RSVP_LABELS, ...overrides };

  const tally = defineAction("tally", { state: RsvpStateSchema, agent: false }, ({ tallies }) =>
    Effect.succeed(tallyRsvp(tallies)),
  );
  const close = defineAction(
    "close",
    {
      state: RsvpStateSchema,
      destructive: true,
      description: "Close RSVPs and post the headcount",
    },
    ({ tallies }) => Effect.succeed(closeRsvp(tallies, labels)),
  );

  return defineBlock({
    title: "RSVP",
    icon: "calendar",
    insertable: true,
    ...presentation,
    type,
    props: RsvpPropsSchema,
    state: RsvpStateSchema,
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
