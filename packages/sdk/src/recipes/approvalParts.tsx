import type { ActionBlockInfo } from "#app/actionTypes";
import type { DeliveryActor } from "#app/catalogTypes";
import type { ActionRef } from "#components/handles";
import { Array, Option, Schema } from "effect";
import {
  Actions,
  Block,
  Button,
  Callout,
  Fact,
  Facts,
  Header,
  Status,
  Text,
} from "#components/index";

export const ApprovalFactSchema = Schema.Struct({ label: Schema.String, value: Schema.String });

export const ApprovalPropsSchema = Schema.Struct({
  title: Schema.String,
  description: Schema.optional(Schema.String),
  requestedBy: Schema.optional(Schema.String),
  approvers: Schema.optional(Schema.Array(Schema.String)),
  facts: Schema.optional(Schema.Array(ApprovalFactSchema)),
});

export const ApprovalStateSchema = Schema.Struct({
  status: Schema.Literal("pending", "approved", "rejected"),
  decidedBy: Schema.optional(Schema.String),
});

export type ApprovalProps = typeof ApprovalPropsSchema.Type;

export type ApprovalState = typeof ApprovalStateSchema.Type;

export interface ApprovalLabels {
  readonly pending: string;
  readonly approved: string;
  readonly rejected: string;
  readonly approve: string;
  readonly reject: string;
  readonly requestedBy: string;
  readonly confirmTitle: string;
  readonly confirmBody: string;
  readonly notAllowed: string;
}

export const APPROVAL_LABELS: ApprovalLabels = {
  pending: "Waiting for approval",
  approved: "Approved",
  rejected: "Rejected",
  approve: "Approve",
  reject: "Reject",
  requestedBy: "Requested by",
  confirmTitle: "Reject this request?",
  confirmBody: "The requester sees the rejection right away.",
  notAllowed: "Only the listed approvers can decide this request.",
};

export const APPROVAL_INITIAL_STATE: ApprovalState = { status: "pending" };

export interface ApprovalDecision {
  readonly decision: "approved" | "rejected";
  readonly actor: DeliveryActor | undefined;
  readonly block: ActionBlockInfo | undefined;
  readonly labels: ApprovalLabels;
}

const approversOf = (block: ActionBlockInfo | undefined) =>
  Option.match(Schema.decodeUnknownOption(ApprovalPropsSchema)(block?.props), {
    onNone: () => [],
    onSome: ({ approvers }) => approvers ?? [],
  });

const mayDecide = (approvers: ReadonlyArray<string>, actor: DeliveryActor | undefined) =>
  approvers.length === 0 || (actor !== undefined && approvers.includes(actor.memberId));

export const decideApproval = ({ actor, block, decision, labels }: ApprovalDecision) => {
  const by = actor?.name ?? "";
  const verdict = decision === "approved" ? labels.approved : labels.rejected;

  return mayDecide(approversOf(block), actor)
    ? {
        state: { status: decision, decidedBy: by },
        final: { summary: by.length === 0 ? verdict : `${verdict} by ${by}` },
      }
    : { notice: { tone: "danger" as const, text: labels.notAllowed } };
};

const STATUS_STATE = { pending: "queued", approved: "success", rejected: "failure" } as const;

export interface ApprovalViewProps {
  readonly props: ApprovalProps;
  readonly state: ApprovalState;
  readonly actions: { readonly approve: ActionRef<false>; readonly reject: ActionRef<true> };
  readonly labels: ApprovalLabels;
}

const ApprovalControls = ({ actions, labels, props }: Omit<ApprovalViewProps, "state">) => {
  const approvers = props.approvers ?? [];

  return (
    <Actions
      audience={Array.isNonEmptyReadonlyArray(approvers) ? { members: approvers } : undefined}
    >
      <Button label={labels.approve} icon="check" action={actions.approve} />
      <Button
        label={labels.reject}
        icon="ban"
        action={actions.reject}
        confirm={{ title: labels.confirmTitle, body: labels.confirmBody }}
      />
    </Actions>
  );
};

const ApprovalOutcome = ({ labels, state }: Pick<ApprovalViewProps, "labels" | "state">) => {
  const verdict = state.status === "approved" ? labels.approved : labels.rejected;

  return (
    <Callout tone={state.status === "approved" ? "success" : "danger"} title={verdict}>
      <Text>{state.decidedBy === undefined ? verdict : `${verdict} by ${state.decidedBy}`}</Text>
    </Callout>
  );
};

export const ApprovalView = ({ actions, labels, props, state }: ApprovalViewProps) => (
  <Block summary={`${props.title}: ${labels[state.status]}`}>
    <Header trailing={<Status state={STATUS_STATE[state.status]} label={labels[state.status]} />}>
      {props.title}
    </Header>
    {props.description === undefined ? null : <Text>{props.description}</Text>}
    {props.requestedBy === undefined && props.facts === undefined ? null : (
      <Facts>
        {props.requestedBy === undefined ? null : (
          <Fact label={labels.requestedBy}>{props.requestedBy}</Fact>
        )}
        {Array.map(props.facts ?? [], (fact) => Fact({ label: fact.label, children: fact.value }))}
      </Facts>
    )}
    {state.status === "pending" ? (
      <ApprovalControls actions={actions} labels={labels} props={props} />
    ) : (
      <ApprovalOutcome labels={labels} state={state} />
    )}
  </Block>
);
