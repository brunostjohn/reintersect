import type { ChoiceLabel } from "#components/choice";
import type { ActionRef, InputHandle } from "#components/handles";
import { Array, Option, Order, pipe, Record, Schema } from "effect";
import {
  Actions,
  Block,
  Button,
  Callout,
  ChoiceGroup,
  Header,
  MetaItem,
  MetaList,
  Status,
  Text,
  Time,
} from "#components/index";

export const PollPropsSchema = Schema.Struct({
  question: Schema.String,
  closesAt: Schema.optional(Schema.String),
});

export const PollStateSchema = Schema.Struct({
  closed: Schema.Boolean,
  winners: Schema.optional(Schema.Array(Schema.String)),
  votes: Schema.optional(Schema.Number),
});

export type PollProps = typeof PollPropsSchema.Type;

export type PollState = typeof PollStateSchema.Type;

export interface PollLabels {
  readonly vote: string;
  readonly close: string;
  readonly confirmTitle: string;
  readonly confirmBody: string;
  readonly closes: string;
  readonly closed: string;
  readonly noVotes: string;
  readonly won: (choice: string, votes: number) => string;
  readonly tied: (choices: ReadonlyArray<string>, votes: number) => string;
}

const votesText = (votes: number) => `${votes} ${votes === 1 ? "vote" : "votes"}`;

export const POLL_LABELS: PollLabels = {
  vote: "Your vote",
  close: "Close poll",
  confirmTitle: "Close this poll?",
  confirmBody: "Votes stop counting once the poll closes.",
  closes: "Closes",
  closed: "Poll closed",
  noVotes: "The poll closed with no votes.",
  won: (choice, votes) => `${choice} won with ${votesText(votes)}.`,
  tied: (choices, votes) => `${choices.join(" and ")} tied with ${votesText(votes)} each.`,
};

export const POLL_INITIAL_STATE: PollState = { closed: false };

export type ChoiceLabels<V extends string> = { readonly [K in V]: string | ChoiceLabel };

const labelOf = <V extends string>(choiceLabels: ChoiceLabels<V>, value: string) =>
  Option.match(Record.get<string, string | ChoiceLabel>(choiceLabels, value), {
    onNone: () => value,
    onSome: (label) => (typeof label === "string" ? label : label.label),
  });

export interface PollSummaryOptions<V extends string> {
  readonly state: PollState;
  readonly choiceLabels: ChoiceLabels<V>;
  readonly labels: PollLabels;
}

export const pollOutcome = <V extends string>({
  choiceLabels,
  labels,
  state,
}: PollSummaryOptions<V>) => {
  const winners = Array.map(state.winners ?? [], (value) => labelOf(choiceLabels, value));
  const votes = state.votes ?? 0;

  if (!Array.isNonEmptyReadonlyArray(winners)) return labels.noVotes;
  return winners.length === 1 ? labels.won(winners[0], votes) : labels.tied(winners, votes);
};

const ChoiceTalliesSchema = Schema.Struct({
  choice: Schema.Record({ key: Schema.String, value: Schema.Number }),
});

export const choiceCounts = (tallies: unknown) =>
  Option.match(Schema.decodeUnknownOption(ChoiceTalliesSchema)(tallies), {
    onNone: () => ({}),
    onSome: ({ choice }) => choice,
  });

export interface ClosePollOptions<V extends string> {
  readonly counts: Readonly<Record<string, number>>;
  readonly choiceLabels: ChoiceLabels<V>;
  readonly labels: PollLabels;
}

export const closePoll = <V extends string>({
  choiceLabels,
  counts,
  labels,
}: ClosePollOptions<V>) => {
  const entries = Record.toEntries(counts);
  const top = pipe(
    Array.map(entries, ([, count]) => count),
    Array.match({ onEmpty: () => 0, onNonEmpty: (all) => Array.max(all, Order.number) }),
  );
  const winners =
    top === 0
      ? []
      : Array.filterMap(entries, ([value, count]) =>
          count === top ? Option.some(value) : Option.none(),
        );
  const state = { closed: true, winners, votes: top };

  return { state, final: { summary: pollOutcome({ state, choiceLabels, labels }) } };
};

export interface PollViewProps<V extends string> {
  readonly props: PollProps;
  readonly state: PollState;
  readonly input: InputHandle<V>;
  readonly choiceLabels: ChoiceLabels<V>;
  readonly close: ActionRef<true>;
  readonly labels: PollLabels;
}

export const PollView = <V extends string>(view: PollViewProps<V>) => {
  const { choiceLabels, close, input, labels, props, state } = view;
  const outcome = pollOutcome({ state, choiceLabels, labels });

  return (
    <Block summary={state.closed ? `${props.question} ${outcome}` : props.question}>
      <Header trailing={state.closed ? <Status state="done" label={labels.closed} /> : undefined}>
        {props.question}
      </Header>
      <ChoiceGroup input={input} label={labels.vote} labels={choiceLabels} results="host" />
      {props.closesAt === undefined || state.closed ? null : (
        <MetaList>
          <MetaItem icon="clock">
            {labels.closes} <Time datetime={props.closesAt} format="relative" />
          </MetaItem>
        </MetaList>
      )}
      {state.closed ? (
        <Callout tone="success" title={labels.closed}>
          <Text>{outcome}</Text>
        </Callout>
      ) : (
        <Actions audience="creator">
          <Button
            label={labels.close}
            icon="lock"
            action={close}
            confirm={{ title: labels.confirmTitle, body: labels.confirmBody }}
          />
        </Actions>
      )}
    </Block>
  );
};
