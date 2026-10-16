import type { BlockPresentation } from "#app/blockTypes";
import type { ApprovalLabels } from "./approvalParts";
import { Effect } from "effect";
import { defineAction } from "#effect/action";
import { defineBlock } from "#effect/block";
import {
  APPROVAL_INITIAL_STATE,
  APPROVAL_LABELS,
  ApprovalPropsSchema,
  ApprovalStateSchema,
  ApprovalView,
  decideApproval,
} from "./approvalParts";

export interface EffectApprovalOptions<Type extends string> extends BlockPresentation {
  readonly type: Type;
  readonly labels?: Partial<ApprovalLabels>;
}

export const approval = <const Type extends string>(options: EffectApprovalOptions<Type>) => {
  const { labels: overrides, type, ...presentation } = options;
  const labels = { ...APPROVAL_LABELS, ...overrides };

  const approve = defineAction(
    "approve",
    { state: ApprovalStateSchema, description: "Approve the request" },
    ({ actor, block }) =>
      Effect.succeed(decideApproval({ decision: "approved", actor, block, labels })),
  );
  const reject = defineAction(
    "reject",
    { state: ApprovalStateSchema, destructive: true, description: "Reject the request" },
    ({ actor, block }) =>
      Effect.succeed(decideApproval({ decision: "rejected", actor, block, labels })),
  );

  return defineBlock({
    title: "Approval",
    icon: "shield-check",
    insertable: true,
    ...presentation,
    type,
    props: ApprovalPropsSchema,
    state: ApprovalStateSchema,
    initialState: APPROVAL_INITIAL_STATE,
    actions: { approve, reject },
  }).render((props, context) => (
    <ApprovalView props={props} state={context.state} actions={context.actions} labels={labels} />
  ));
};
