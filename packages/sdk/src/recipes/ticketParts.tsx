import type { ActionRef } from "#components/handles";
import type { StatusState, Tone } from "#components/vocabulary";
import { Array, Schema } from "effect";
import {
  Actions,
  Badge,
  Block,
  Button,
  Fact,
  Facts,
  Header,
  Status,
  Text,
} from "#components/index";

export const TicketStatusSchema = Schema.Literal("open", "in_progress", "done", "closed");

export const TicketPrioritySchema = Schema.Literal("low", "medium", "high", "urgent");

export const TicketTagSchema = Schema.Struct({
  name: Schema.String,
  color: Schema.optional(Schema.TemplateLiteral("#", Schema.String)),
});

export const TicketPropsSchema = Schema.Struct({
  key: Schema.String,
  title: Schema.String,
  url: Schema.optional(Schema.String),
  assignee: Schema.optional(Schema.String),
  priority: Schema.optional(TicketPrioritySchema),
  tags: Schema.optional(Schema.Array(TicketTagSchema)),
});

export const TicketStateSchema = Schema.Struct({ status: TicketStatusSchema });

export const TicketMoveSchema = Schema.Struct({
  status: Schema.Literal("open", "in_progress", "done"),
});

export type TicketStatus = typeof TicketStatusSchema.Type;

export type TicketPriority = typeof TicketPrioritySchema.Type;

export type TicketProps = typeof TicketPropsSchema.Type;

export type TicketState = typeof TicketStateSchema.Type;

export interface TicketLabels {
  readonly status: { readonly [S in TicketStatus]: string };
  readonly priority: { readonly [P in TicketPriority]: string };
  readonly assignee: string;
  readonly priorityLabel: string;
  readonly unassigned: string;
  readonly start: string;
  readonly done: string;
  readonly reopen: string;
  readonly close: string;
  readonly confirmTitle: string;
  readonly open: string;
}

export const TICKET_LABELS: TicketLabels = {
  status: { open: "Open", in_progress: "In progress", done: "Done", closed: "Closed" },
  priority: { low: "Low", medium: "Medium", high: "High", urgent: "Urgent" },
  assignee: "Assignee",
  priorityLabel: "Priority",
  unassigned: "Unassigned",
  start: "Start work",
  done: "Mark done",
  reopen: "Reopen",
  close: "Close ticket",
  confirmTitle: "Close this ticket?",
  open: "Open ticket",
};

export const TICKET_INITIAL_STATE: TicketState = { status: "open" };

const STATUS_STATE: { readonly [S in TicketStatus]: StatusState } = {
  open: "neutral",
  in_progress: "running",
  done: "success",
  closed: "cancelled",
};

const PRIORITY_TONE: { readonly [P in TicketPriority]: Tone } = {
  low: "neutral",
  medium: "info",
  high: "warning",
  urgent: "danger",
};

export const moveTicket = (status: "open" | "in_progress" | "done") => ({ state: { status } });

export const closeTicket = () => ({ state: { status: "closed" as const } });

export interface TicketViewProps {
  readonly props: TicketProps;
  readonly state: TicketState;
  readonly actions: {
    readonly move: {
      readonly with: (args: {
        readonly status: "open" | "in_progress" | "done";
      }) => ActionRef<false>;
    };
    readonly close: ActionRef<true>;
  };
  readonly labels: TicketLabels;
}

const NEXT_MOVE = {
  open: { status: "in_progress", label: "start" },
  in_progress: { status: "done", label: "done" },
  done: { status: "open", label: "reopen" },
  closed: { status: "open", label: "reopen" },
} as const;

interface TagBadgeProps {
  readonly tag: typeof TicketTagSchema.Type;
}

const TagBadge = ({ tag }: TagBadgeProps) =>
  tag.color === undefined ? (
    <Badge label={tag.name} />
  ) : (
    <Badge label={tag.name} swatch={tag.color} />
  );

interface PriorityBadgeProps {
  readonly label: string;
  readonly tone: Tone;
}

const PriorityBadge = ({ label, tone }: PriorityBadgeProps) =>
  tone === "neutral" ? <Badge label={label} /> : <Badge label={label} tone={tone} />;

export const TicketView = ({ actions, labels, props, state }: TicketViewProps) => {
  const next = NEXT_MOVE[state.status];
  const closed = state.status === "closed";
  const openLink =
    props.url === undefined ? null : (
      <Button type="link" label={labels.open} icon="external-link" href={props.url} />
    );

  return (
    <Block summary={`${props.key} ${props.title}: ${labels.status[state.status]}`}>
      <Header
        href={props.url}
        trailing={<Status state={STATUS_STATE[state.status]} label={labels.status[state.status]} />}
      >
        {props.title}
      </Header>
      <Text>
        <Badge label={props.key} />
        {Array.map(props.tags ?? [], (tag) => TagBadge({ tag }))}
      </Text>
      <Facts>
        <Fact label={labels.assignee}>{props.assignee ?? labels.unassigned}</Fact>
        {props.priority === undefined ? null : (
          <Fact label={labels.priorityLabel}>
            <PriorityBadge
              label={labels.priority[props.priority]}
              tone={PRIORITY_TONE[props.priority]}
            />
          </Fact>
        )}
      </Facts>
      <Actions>
        {closed ? openLink : null}
        <Button label={labels[next.label]} action={actions.move.with({ status: next.status })} />
        {closed ? null : (
          <Button
            label={labels.close}
            action={actions.close}
            confirm={{ title: labels.confirmTitle }}
          />
        )}
        {closed ? null : openLink}
      </Actions>
    </Block>
  );
};
