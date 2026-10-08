import type { HarnessStepPart, HarnessSubagentStep } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";
import { ELLIPSIS } from "./activityLabels";

export type SubagentGroupPhase =
  | "running"
  | "stillRunning"
  | "started"
  | "completed"
  | "failed"
  | "cancelled"
  | "lost";

export interface CountedLabel {
  readonly before: string;
  readonly count: number;
  readonly after: string;
}

export interface SubagentGroupSummary {
  readonly label: CountedLabel;
  readonly ongoing: boolean;
  readonly unfinished: number;
}

interface SubagentSource {
  readonly part: HarnessStepPart;
  readonly step: HarnessSubagentStep;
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

export const groupRuns = <Row>(rows: readonly Row[], isMember: (row: Row) => boolean) =>
  Array.match(rows, {
    onEmpty: (): Row[][] => [],
    onNonEmpty: (present) =>
      Array.flatMap(
        Array.groupWith(present, (left, right) => isMember(left) && isMember(right)),
        (run): Row[][] => (run.length > 1 && isMember(run[0]) ? [run] : Array.map(run, Array.of)),
      ),
  });

export const subagentPartPhase = ({ part, step }: SubagentSource) => {
  if (part.stopped === true) return "cancelled";
  if (part.state === "output-available")
    return step.background && step.result === undefined ? "started" : "completed";
  if (part.state === "output-error") return "failed";
  if (part.state === "output-denied") return "cancelled";

  return "running";
};

const counted = ({ lead, count, total, tail }: CountedOptions): CountedLabel => ({
  before: lead,
  count,
  after: `${
    count === total
      ? m.agents_activity_subagent_group_unit({ count: total })
      : m.agents_activity_subagent_group_of_unit({ total })
  }${tail}`,
});

const countOf = (phases: readonly SubagentGroupPhase[], phase: SubagentGroupPhase) =>
  Array.filter(phases, (candidate) => candidate === phase).length;

export const subagentGroupSummary = (
  phases: readonly SubagentGroupPhase[],
): SubagentGroupSummary => {
  const total = phases.length;
  const unfinished = Array.filter(phases, (phase) => UNFINISHED_PHASES.has(phase)).length;
  const running = countOf(phases, "running");
  const stillRunning = countOf(phases, "stillRunning");
  const started = countOf(phases, "started");
  const summary = (lead: string, count: number, tail: string, ongoing: boolean) => ({
    label: counted({ lead, count, total, tail }),
    ongoing,
    unfinished,
  });

  if (running > 0)
    return summary(m.agents_activity_subagent_group_running(), running, ELLIPSIS, true);
  if (stillRunning > 0)
    return summary(m.agents_activity_subagent_group_still_running(), stillRunning, ".", false);
  if (started > 0) return summary(m.agents_activity_subagent_group_started(), started, ".", false);

  return summary(m.agents_activity_group_ran(), total, ".", false);
};

export const countedText = ({ before, count, after }: CountedLabel) =>
  `${before} ${count} ${after}`;
