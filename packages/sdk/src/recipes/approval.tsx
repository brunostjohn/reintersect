import type { BlockPresentation } from "#app/blockTypes";
import type { ApprovalLabels } from "./approvalParts";
import { defineAction } from "#app/action";
import { defineBlock } from "#app/block";
import { decodingSchema } from "#effect/schema";
import {
  APPROVAL_INITIAL_STATE,
  APPROVAL_LABELS,
  ApprovalPropsSchema,
  ApprovalStateSchema,
  ApprovalView,
  decideApproval,
} from "./approvalParts";

export type {
  ApprovalLabels,
  ApprovalProps,
  ApprovalState,
  ApprovalViewProps,
} from "./approvalParts";
export {
  APPROVAL_INITIAL_STATE,
  APPROVAL_LABELS,
  ApprovalPropsSchema,
  ApprovalStateSchema,
  ApprovalView,
  decideApproval,
} from "./approvalParts";

export interface ApprovalOptions<Type extends string> extends BlockPresentation {
  readonly type: Type;
  readonly labels?: Partial<ApprovalLabels>;
}

export const approval = <const Type extends string>(options: ApprovalOptions<Type>) => {
  const { labels: overrides, type, ...presentation } = options;
  const labels = { ...APPROVAL_LABELS, ...overrides };
  const state = decodingSchema(ApprovalStateSchema);

  const approve = defineAction(
    "approve",
    { state, description: "Approve the request" },
    ({ actor, block }) => decideApproval({ decision: "approved", actor, block, labels }),
  );
  const reject = defineAction(
    "reject",
    { state, destructive: true, description: "Reject the request" },
    ({ actor, block }) => decideApproval({ decision: "rejected", actor, block, labels }),
  );

  return defineBlock({
    title: "Approval",
    icon: "shield-check",
    insertable: true,
    ...presentation,
    type,
    props: decodingSchema(ApprovalPropsSchema),
    state,
    initialState: APPROVAL_INITIAL_STATE,
    actions: { approve, reject },
  }).render((props, context) => (
    <ApprovalView props={props} state={context.state} actions={context.actions} labels={labels} />
  ));
};
