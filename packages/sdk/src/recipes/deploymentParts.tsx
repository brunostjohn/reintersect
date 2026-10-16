import type { ActionRef } from "#components/handles";
import type { StatusState } from "#components/vocabulary";
import { Array, Schema } from "effect";
import {
  Actions,
  Block,
  Button,
  Callout,
  Header,
  Icon,
  MetaItem,
  MetaList,
  Status,
  Step,
  Steps,
  Text,
} from "#components/index";

export const DeploymentStepStateSchema = Schema.Literal(
  "neutral",
  "queued",
  "running",
  "success",
  "warning",
  "failure",
  "done",
  "cancelled",
  "skipped",
  "blocked",
);

export const DeploymentStepSchema = Schema.Struct({
  label: Schema.String,
  state: DeploymentStepStateSchema,
  description: Schema.optional(Schema.String),
});

export const DeploymentPropsSchema = Schema.Struct({
  service: Schema.String,
  environment: Schema.String,
  version: Schema.optional(Schema.String),
  url: Schema.optional(Schema.String),
  logsUrl: Schema.optional(Schema.String),
  commitUrl: Schema.optional(Schema.String),
});

export const DeploymentStateSchema = Schema.Struct({
  status: Schema.Literal("queued", "running", "success", "failure", "cancelled"),
  steps: Schema.Array(DeploymentStepSchema),
  error: Schema.optional(Schema.NullOr(Schema.String)),
});

export type DeploymentProps = typeof DeploymentPropsSchema.Type;

export type DeploymentState = typeof DeploymentStateSchema.Type;

export type DeploymentStatus = DeploymentState["status"];

export interface DeploymentLabels {
  readonly title: (service: string, environment: string) => string;
  readonly status: { readonly [S in DeploymentStatus]: string };
  readonly open: string;
  readonly logs: string;
  readonly commit: string;
  readonly cancel: string;
  readonly confirmTitle: string;
  readonly confirmBody: string;
  readonly retry: string;
}

export const DEPLOYMENT_LABELS: DeploymentLabels = {
  title: (service, environment) => `${service} to ${environment}`,
  status: {
    queued: "Queued",
    running: "Deploying",
    success: "Live",
    failure: "Failed",
    cancelled: "Cancelled",
  },
  open: "Open",
  logs: "Logs",
  commit: "Commit",
  cancel: "Cancel",
  confirmTitle: "Cancel this deployment?",
  confirmBody: "Steps that already ran stay in place.",
  retry: "Retry",
};

export const DEPLOYMENT_INITIAL_STATE: DeploymentState = { status: "queued", steps: [] };

const ACTIVE: ReadonlyArray<DeploymentStatus> = ["queued", "running"];

const STATUS_STATE: { readonly [S in DeploymentStatus]: StatusState } = {
  queued: "queued",
  running: "running",
  success: "success",
  failure: "failure",
  cancelled: "cancelled",
};

const cancelledStep = (step: DeploymentState["steps"][number]) =>
  step.state === "queued" || step.state === "running"
    ? { ...step, state: "cancelled" as const }
    : step;

export const cancelDeployment = (state: DeploymentState) => ({
  state: { status: "cancelled" as const, steps: Array.map(state.steps, cancelledStep) },
});

export const retryDeployment = (state: DeploymentState) => ({
  state: {
    status: "queued" as const,
    steps: Array.map(state.steps, (step) => ({ ...step, state: "queued" as const })),
    error: null,
  },
});

export interface DeploymentViewProps {
  readonly props: DeploymentProps;
  readonly state: DeploymentState;
  readonly actions: { readonly cancel: ActionRef<true>; readonly retry: ActionRef<false> };
  readonly labels: DeploymentLabels;
}

const isActive = (status: DeploymentStatus) => Array.contains(ACTIVE, status);

const canRetry = (status: DeploymentStatus) => status === "failure" || status === "cancelled";

const linkButtons = ({ labels, props, state }: DeploymentViewProps) => {
  const open =
    props.url === undefined ? null : (
      <Button type="link" label={labels.open} icon="external-link" href={props.url} />
    );
  const logs =
    props.logsUrl === undefined ? null : (
      <Button type="link" label={labels.logs} icon="file-text" href={props.logsUrl} />
    );
  const commit =
    props.commitUrl === undefined ? null : (
      <Button
        type="link"
        label={labels.commit}
        icon="git-commit-horizontal"
        href={props.commitUrl}
      />
    );

  return state.status === "success" ? [open, logs, commit] : [logs, open, commit];
};

const DeploymentControls = (view: DeploymentViewProps) => {
  const { actions, labels, state } = view;

  return (
    <Actions>
      {canRetry(state.status) ? (
        <Button label={labels.retry} icon="rotate-ccw" action={actions.retry} />
      ) : null}
      {linkButtons(view)}
      {isActive(state.status) ? (
        <Button
          label={labels.cancel}
          action={actions.cancel}
          confirm={{ title: labels.confirmTitle, body: labels.confirmBody }}
        />
      ) : null}
    </Actions>
  );
};

export const DeploymentView = (view: DeploymentViewProps) => {
  const { labels, props, state } = view;
  const title = labels.title(props.service, props.environment);
  const hasControls =
    props.url !== undefined ||
    props.logsUrl !== undefined ||
    props.commitUrl !== undefined ||
    state.status !== "success";

  return (
    <Block summary={`${title}: ${labels.status[state.status]}`}>
      <Header
        leading={<Icon name="rocket" />}
        trailing={<Status state={STATUS_STATE[state.status]} label={labels.status[state.status]} />}
      >
        {title}
      </Header>
      {props.version === undefined ? null : (
        <MetaList>
          <MetaItem icon="git-commit-horizontal">{props.version}</MetaItem>
        </MetaList>
      )}
      {Array.isNonEmptyReadonlyArray(state.steps) ? (
        <Steps>{Array.map(state.steps, (step) => Step(step))}</Steps>
      ) : null}
      {state.error === undefined || state.error === null ? null : (
        <Callout tone="danger">
          <Text>{state.error}</Text>
        </Callout>
      )}
      {hasControls ? <DeploymentControls {...view} /> : null}
    </Block>
  );
};
