import type { BlockPresentation } from "#app/blockTypes";
import type { ChoiceLabels, PollLabels } from "./pollParts";
import { choice, defineAction } from "#app/action";
import { defineBlock } from "#app/block";
import { decodingSchema } from "#effect/schema";
import {
  choiceCounts,
  closePoll,
  POLL_INITIAL_STATE,
  POLL_LABELS,
  PollPropsSchema,
  PollStateSchema,
  PollView,
} from "./pollParts";

export type { ChoiceLabels, PollLabels, PollProps, PollState, PollViewProps } from "./pollParts";
export {
  choiceCounts,
  closePoll,
  POLL_INITIAL_STATE,
  POLL_LABELS,
  PollPropsSchema,
  PollStateSchema,
  PollView,
  pollOutcome,
} from "./pollParts";

export interface PollOptions<Type extends string, V extends string> extends BlockPresentation {
  readonly type: Type;
  readonly choices: readonly [V, ...ReadonlyArray<V>];
  readonly choiceLabels: ChoiceLabels<NoInfer<V>>;
  readonly anonymous?: boolean;
  readonly multiple?: boolean;
  readonly labels?: Partial<PollLabels>;
}

export const poll = <const Type extends string, const V extends string>(
  options: PollOptions<Type, V>,
) => {
  const {
    anonymous,
    choiceLabels,
    choices,
    labels: overrides,
    multiple,
    type,
    ...presentation
  } = options;
  const labels = { ...POLL_LABELS, ...overrides };
  const inputs = { choice: choice(choices, { anonymous, multiple }) };
  const state = decodingSchema(PollStateSchema);

  const close = defineAction(
    "close",
    { state, destructive: true, description: "Close the poll and announce the result" },
    ({ tallies }) => closePoll({ counts: choiceCounts(tallies), choiceLabels, labels }),
  );

  return defineBlock({
    title: "Poll",
    icon: "chart-bar",
    insertable: true,
    ...presentation,
    type,
    props: decodingSchema(PollPropsSchema),
    state,
    initialState: POLL_INITIAL_STATE,
    inputs,
    actions: { close },
  }).render((props, context) => (
    <PollView
      props={props}
      state={context.state}
      input={context.inputs.choice}
      choiceLabels={choiceLabels}
      close={context.actions.close}
      labels={labels}
    />
  ));
};
