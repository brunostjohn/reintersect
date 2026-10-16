import type { ChoiceAttrs } from "#isomorphic/blockUi/index.ts";
import type {
  ChoiceAppearance,
  ChoiceResult,
  ChoiceResults,
  ChoiceResultsSource,
  IntegrationBlockInputValue,
  IntegrationBlockTally,
  IntegrationBlockVoter,
} from "./types.ts";
import { Array, HashSet, Match, Number, Option, pipe, Record, Schema } from "effect";
import { graphemeLength } from "#isomorphic/blockUi/index.ts";

export interface ChoiceResultsOptions {
  readonly choices: ReadonlyArray<ChoiceAttrs>;
  readonly source: ChoiceResultsSource;
  readonly tallies: ReadonlyArray<IntegrationBlockTally> | undefined;
  readonly anonymous: boolean;
  readonly multiple: boolean;
  readonly final: boolean;
  readonly viewer: IntegrationBlockVoter | undefined;
  readonly selected: ReadonlyArray<string> | undefined;
}

interface Row {
  readonly value: string;
  readonly count: number;
  readonly voters: ReadonlyArray<IntegrationBlockVoter>;
}

export interface ChoiceAppearanceOptions {
  readonly preferred: ChoiceAppearance;
  readonly labels: ReadonlyArray<string>;
}

export const SEGMENTED_MAX = 4;

export const SEGMENT_LABEL_MAX = 16;

export const CHIPS_MAX = 8;

const CHIP_LABEL_MAX = 32;

const labelsWithin = (labels: ReadonlyArray<string>, max: number) =>
  Array.every(labels, (label) => graphemeLength(label) <= max);

export const choiceAppearance = ({ preferred, labels }: ChoiceAppearanceOptions) =>
  Match.value(preferred).pipe(
    Match.when(
      "segmented",
      (): ChoiceAppearance =>
        labels.length >= 2 &&
        labels.length <= SEGMENTED_MAX &&
        labelsWithin(labels, SEGMENT_LABEL_MAX)
          ? "segmented"
          : "list",
    ),
    Match.when(
      "chips",
      (): ChoiceAppearance =>
        labels.length <= CHIPS_MAX && labelsWithin(labels, CHIP_LABEL_MAX) ? "chips" : "list",
    ),
    Match.orElse((): ChoiceAppearance => "list"),
  );

const hostRow = (
  choice: ChoiceAttrs,
  { tallies = [], anonymous, viewer, selected }: ChoiceResultsOptions,
): Row => {
  const tally = Array.findFirst(tallies, (row) => row.value === choice.value);
  const count = Option.match(tally, { onNone: () => 0, onSome: (row) => row.count });
  const voters = anonymous
    ? []
    : Option.match(tally, { onNone: () => [], onSome: (row) => row.voters });

  if (anonymous || viewer === undefined || selected === undefined) {
    return { value: choice.value, count, voters };
  }

  const isViewer = (voter: IntegrationBlockVoter) => voter.memberId === viewer.memberId;
  const counted = Array.some(voters, isViewer);
  const chosen = Array.contains(selected, choice.value);
  const others = Array.filter(voters, (voter) => !isViewer(voter));

  return {
    value: choice.value,
    count: Math.max(0, count - (counted ? 1 : 0) + (chosen ? 1 : 0)),
    voters: chosen ? [viewer, ...others] : others,
  };
};

const integrationRow = (choice: ChoiceAttrs): Row => ({
  value: choice.value,
  count: choice.count ?? 0,
  voters: [],
});

const respondentsOf = (rows: ReadonlyArray<Row>, options: ChoiceResultsOptions) => {
  if (options.source !== "host") return undefined;
  if (!options.anonymous) {
    return HashSet.size(
      HashSet.fromIterable(Array.flatMap(rows, (row) => Array.map(row.voters, (v) => v.memberId))),
    );
  }

  return options.multiple ? undefined : Number.sumAll(Array.map(rows, (row) => row.count));
};

export const choiceResults = (options: ChoiceResultsOptions): ChoiceResults | undefined => {
  if (options.source === "none") return undefined;
  if (options.source === "host" && options.tallies === undefined) return undefined;

  const rows = Array.map(options.choices, (choice) =>
    options.source === "host" ? hostRow(choice, options) : integrationRow(choice),
  );
  const respondents = respondentsOf(rows, options);
  const total = respondents || Number.sumAll(Array.map(rows, (row) => row.count));
  const highest = pipe(
    rows,
    Array.reduce(0, (max, row) => Math.max(max, row.count)),
  );

  return {
    respondents,
    byValue: Record.fromEntries(
      Array.map(rows, (row): readonly [string, ChoiceResult] => [
        row.value,
        {
          count: row.count,
          fill: total > 0 ? Math.min(1, row.count / total) : 0,
          voters: row.voters,
          leading: options.final && row.count > 0 && row.count === highest,
        },
      ]),
    ),
  };
};

export const pendingChoiceResults = (options: ChoiceResultsOptions) =>
  options.source === "host" && options.tallies === undefined
    ? choiceResults({ ...options, tallies: [], selected: undefined })
    : undefined;

const isOneOrMany = Schema.is(Schema.Union(Schema.String, Schema.Array(Schema.String)));

export interface ToggleSelectionOptions {
  readonly selected: ReadonlyArray<string>;
  readonly value: string;
  readonly checked: boolean;
  readonly multiple: boolean;
}

export const selectionOf = (value: IntegrationBlockInputValue | undefined) =>
  pipe(
    Option.fromNullable(value),
    Option.filter(isOneOrMany),
    Option.map((selection): ReadonlyArray<string> => Array.ensure(selection)),
    Option.getOrElse((): ReadonlyArray<string> => []),
  );

export const storedViewerValue = (value: IntegrationBlockInputValue) =>
  typeof value === "object" && value !== null && Array.isEmptyReadonlyArray(value) ? null : value;

export const toggleSelection = ({ selected, value, checked, multiple }: ToggleSelectionOptions) => {
  if (!multiple) return checked ? [value] : [];
  if (checked) return Array.dedupe([...selected, value]);

  return Array.filter(selected, (entry) => entry !== value);
};
