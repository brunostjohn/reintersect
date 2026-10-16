import type { BlockPresentation } from "#app/blockTypes";
import type { ChecklistLabels } from "./checklistParts";
import { Effect } from "effect";
import { defineAction } from "#effect/action";
import { defineBlock } from "#effect/block";
import {
  CHECKLIST_INITIAL_STATE,
  CHECKLIST_LABELS,
  ChecklistPropsSchema,
  ChecklistStateSchema,
  ChecklistToggleSchema,
  ChecklistView,
  toggleItem,
} from "./checklistParts";

export interface EffectChecklistOptions<Type extends string> extends BlockPresentation {
  readonly type: Type;
  readonly labels?: Partial<ChecklistLabels>;
}

export const checklist = <const Type extends string>(options: EffectChecklistOptions<Type>) => {
  const { labels: overrides, type, ...presentation } = options;
  const labels = { ...CHECKLIST_LABELS, ...overrides };

  const toggle = defineAction(
    "toggle",
    {
      args: ChecklistToggleSchema,
      state: ChecklistStateSchema,
      description: "Check or uncheck an item",
    },
    ({ args, block, state }) => Effect.succeed(toggleItem({ id: args.id, state, block, labels })),
  );
  const reset = defineAction(
    "reset",
    { state: ChecklistStateSchema, destructive: true, description: "Uncheck every item" },
    () => Effect.succeed({ state: { done: [] } }),
  );

  return defineBlock({
    title: "Checklist",
    icon: "list-checks",
    insertable: true,
    ...presentation,
    type,
    props: ChecklistPropsSchema,
    state: ChecklistStateSchema,
    initialState: CHECKLIST_INITIAL_STATE,
    actions: { toggle, reset },
  }).render((props, context) => (
    <ChecklistView props={props} state={context.state} actions={context.actions} labels={labels} />
  ));
};
