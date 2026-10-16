import type { BlockPresentation } from "#app/blockTypes";
import type { ChecklistLabels } from "./checklistParts";
import { defineAction } from "#app/action";
import { defineBlock } from "#app/block";
import { decodingSchema } from "#effect/schema";
import {
  CHECKLIST_INITIAL_STATE,
  CHECKLIST_LABELS,
  ChecklistPropsSchema,
  ChecklistStateSchema,
  ChecklistToggleSchema,
  ChecklistView,
  toggleItem,
} from "./checklistParts";

export type {
  ChecklistLabels,
  ChecklistProps,
  ChecklistState,
  ChecklistViewProps,
} from "./checklistParts";
export {
  CHECKLIST_INITIAL_STATE,
  CHECKLIST_LABELS,
  CHECKLIST_MAX_ITEMS,
  ChecklistItemSchema,
  ChecklistPropsSchema,
  ChecklistStateSchema,
  ChecklistToggleSchema,
  ChecklistView,
  toggleItem,
} from "./checklistParts";

export interface ChecklistOptions<Type extends string> extends BlockPresentation {
  readonly type: Type;
  readonly labels?: Partial<ChecklistLabels>;
}

export const checklist = <const Type extends string>(options: ChecklistOptions<Type>) => {
  const { labels: overrides, type, ...presentation } = options;
  const labels = { ...CHECKLIST_LABELS, ...overrides };
  const state = decodingSchema(ChecklistStateSchema);

  const toggle = defineAction(
    "toggle",
    { args: decodingSchema(ChecklistToggleSchema), state, description: "Check or uncheck an item" },
    ({ args, block, state: current }) => toggleItem({ id: args.id, state: current, block, labels }),
  );
  const reset = defineAction(
    "reset",
    { state, destructive: true, description: "Uncheck every item" },
    () => ({ state: { done: [] } }),
  );

  return defineBlock({
    title: "Checklist",
    icon: "list-checks",
    insertable: true,
    ...presentation,
    type,
    props: decodingSchema(ChecklistPropsSchema),
    state,
    initialState: CHECKLIST_INITIAL_STATE,
    actions: { toggle, reset },
  }).render((props, context) => (
    <ChecklistView props={props} state={context.state} actions={context.actions} labels={labels} />
  ));
};
