import type { TaskPhase } from "$lib/components/agents/activity/types";
import type { AssetChainRow } from "$lib/components/agents/parts/assetReadGroups";
import type { CountedLabelParts } from "$lib/components/agents/parts/chainGroups";
import type { HarnessStepPart, HarnessSubagentStep } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, pipe } from "effect";
import { ELLIPSIS } from "$lib/components/agents/parts/sentence";

export interface GroupedSubagent {
  readonly part: HarnessStepPart;
  readonly step: HarnessSubagentStep;
  readonly partIndex: number;
}

export interface SubagentGroupItem {
  readonly kind: "subagents";
  readonly partIndex: number;
  readonly parts: Array.NonEmptyReadonlyArray<GroupedSubagent>;
}

export type SubagentChainRow = AssetChainRow | SubagentGroupItem;

export type SubagentGroupPhase = TaskPhase | "started";

export interface SubagentGroupSummary {
  readonly label: CountedLabelParts;
  readonly ongoing: boolean;
  readonly unfinished: number;
}

interface CountedOptions {
  readonly lead: string;
  readonly count: number;
  readonly total: number;
  readonly tail: string;
}

const UNFINISHED_PHASES: ReadonlySet<SubagentGroupPhase> = new Set<SubagentGroupPhase>([
  "failed",
  "cancelled",
  "lost",
]);

const asSubagent = (row: AssetChainRow) => {
  if (row.kind !== "part" || row.part.type !== "harness-step")
    return Option.none<GroupedSubagent>();
  if (row.part.step.kind !== "subagent") return Option.none<GroupedSubagent>();

  return Option.some<GroupedSubagent>({
    part: row.part,
    step: row.part.step,
    partIndex: row.partIndex,
  });
};

const isSubagentRow = (row: AssetChainRow) => Option.isSome(asSubagent(row));

const isGroup = (subagents: GroupedSubagent[]): subagents is Array.NonEmptyArray<GroupedSubagent> =>
  subagents.length > 1;

const subagentRun = (run: Array.NonEmptyReadonlyArray<AssetChainRow>) =>
  pipe(
    Option.all(Array.map(run, asSubagent)),
    Option.filter(isGroup),
    Option.match({
      onNone: (): ReadonlyArray<SubagentChainRow> => run,
      onSome: (subagents): ReadonlyArray<SubagentChainRow> => [
        { kind: "subagents", partIndex: run[0].partIndex, parts: subagents },
      ],
    }),
  );

export const groupSubagents = (rows: ReadonlyArray<AssetChainRow>) =>
  Array.match(rows, {
    onEmpty: (): SubagentChainRow[] => [],
    onNonEmpty: (present) =>
      Array.flatMap(
        Array.groupWith(present, (left, right) => isSubagentRow(left) && isSubagentRow(right)),
        subagentRun,
      ),
  });

export const subagentPartPhase = ({ part, step }: Pick<GroupedSubagent, "part" | "step">) =>
  Match.value(part).pipe(
    Match.when({ stopped: true }, (): SubagentGroupPhase => "cancelled"),
    Match.when(
      { state: "output-available" },
      (): SubagentGroupPhase =>
        step.background && step.result === undefined ? "started" : "completed",
    ),
    Match.when({ state: "output-error" }, (): SubagentGroupPhase => "failed"),
    Match.when({ state: "output-denied" }, (): SubagentGroupPhase => "cancelled"),
    Match.orElse((): SubagentGroupPhase => "running"),
  );

const counted = ({ lead, count, total, tail }: CountedOptions): CountedLabelParts => ({
  before: lead,
  count,
  after: `${
    count === total
      ? m.agents_activity_subagent_group_unit({ count: total })
      : m.agents_activity_subagent_group_of_unit({ total })
  }${tail}`,
});

const countOf = (
  phases: ReadonlyArray<SubagentGroupPhase>,
  matches: (phase: SubagentGroupPhase) => boolean,
) => Array.filter(phases, matches).length;

export const subagentGroupSummary = (
  phases: ReadonlyArray<SubagentGroupPhase>,
): SubagentGroupSummary => {
  const total = phases.length;
  const running = countOf(phases, (phase) => phase === "running");
  const stillRunning = countOf(phases, (phase) => phase === "stillRunning");
  const started = countOf(phases, (phase) => phase === "started");
  const unfinished = countOf(phases, (phase) => UNFINISHED_PHASES.has(phase));

  if (running > 0) {
    return {
      label: counted({
        lead: m.agents_activity_subagent_group_running(),
        count: running,
        total,
        tail: ELLIPSIS,
      }),
      ongoing: true,
      unfinished,
    };
  }

  if (stillRunning > 0) {
    return {
      label: counted({
        lead: m.agents_activity_subagent_group_still_running(),
        count: stillRunning,
        total,
        tail: ".",
      }),
      ongoing: false,
      unfinished,
    };
  }

  if (started > 0) {
    return {
      label: counted({
        lead: m.agents_activity_subagent_group_started(),
        count: started,
        total,
        tail: ".",
      }),
      ongoing: false,
      unfinished,
    };
  }

  return {
    label: counted({ lead: m.agents_activity_group_ran(), count: total, total, tail: "." }),
    ongoing: false,
    unfinished,
  };
};
