import type { TranscriptTiming } from "@reintersect/database/agentTranscript";
import type { WorkingLine } from "$lib/components/agents/workingLines";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";
import { formatNameList } from "$lib/components/agents/parts/activity";
import { lowerFirst, ongoingLabel } from "$lib/components/agents/parts/sentence";

const TICK_MS = 1000;

interface ChainTickOptions {
  timing?: TranscriptTiming;
  startedAt?: number;
  firstStepIndex: number;
  nowMs: number;
}

export const getChainTickDelayMs = ({
  timing,
  startedAt,
  firstStepIndex,
  nowMs,
}: ChainTickOptions) => {
  const anchorMs = timing?.steps.at(firstStepIndex)?.startedAt ?? startedAt;

  if (anchorMs === undefined) return TICK_MS;

  const delayMs = Math.ceil((nowMs - anchorMs) / TICK_MS) * TICK_MS + anchorMs - nowMs;

  return delayMs > 0 ? delayMs : TICK_MS;
};

interface OpenStepOptions {
  timing: TranscriptTiming | undefined;
  lastStepIndex: number;
}

export const withOpenStep = ({ timing, lastStepIndex }: OpenStepOptions) => {
  const lastFinishedAt = timing?.steps.at(-1)?.finishedAt;

  if (timing === undefined || lastFinishedAt === undefined) return timing;
  if (timing.steps.length > lastStepIndex) return timing;

  return { ...timing, steps: [...timing.steps, { startedAt: lastFinishedAt }] };
};

interface ChainDurationOptions {
  timing?: TranscriptTiming;
  startedAt?: number;
  firstStepIndex: number;
  lastStepIndex: number;
  runningAtMs?: number;
}

export const getChainDurationMs = ({
  timing,
  startedAt,
  firstStepIndex,
  lastStepIndex,
  runningAtMs,
}: ChainDurationOptions) => {
  const steps =
    timing === undefined
      ? []
      : Array.take(Array.drop(timing.steps, firstStepIndex), lastStepIndex - firstStepIndex + 1);
  const closedMs = Array.reduce(
    steps,
    0,
    (total, step) => total + Math.max(0, (step.finishedAt ?? step.startedAt) - step.startedAt),
  );
  const lastStep = steps.at(-1);
  const openStepStartedAt =
    lastStep !== undefined && (lastStep.finishedAt ?? lastStep.startedAt) <= lastStep.startedAt
      ? lastStep.startedAt
      : undefined;

  if (runningAtMs !== undefined) {
    if (openStepStartedAt !== undefined) {
      return closedMs + Math.max(0, runningAtMs - openStepStartedAt);
    }

    if (closedMs > 0) return closedMs;

    return startedAt === undefined ? undefined : Math.max(0, runningAtMs - startedAt);
  }

  if (closedMs > 0) return closedMs;
  if (startedAt === undefined || timing?.finishedAt === undefined) return;

  return Math.max(0, timing.finishedAt - startedAt);
};

export const formatDuration = (durationMs: number) => {
  const seconds = Math.max(1, Math.floor(durationMs / 1000));

  if (seconds < 60) return m.common_time_seconds_compact({ seconds });

  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;

  return remainder === 0
    ? m.common_time_minutes_compact({ minutes })
    : m.common_time_minutes_seconds_compact({ minutes, seconds: remainder });
};

export const formatWorkingLabel = (line: WorkingLine, elapsedMs?: number) =>
  elapsedMs === undefined || elapsedMs < 1000
    ? ongoingLabel(line.active)
    : m.common_labels_label_with_duration({
        label: ongoingLabel(line.active),
        duration: formatDuration(elapsedMs),
      });

export interface ChainFacts {
  durationMs?: number;
  usedApps: string[];
  totalCalls: number;
  webSearchCalls: number;
  connectedApps: string[];
  questionCount: number;
  subagentCount?: number;
}

export type ToolUsageFacts = Pick<
  ChainFacts,
  "usedApps" | "totalCalls" | "webSearchCalls" | "connectedApps"
>;

export const mergeToolUsage = (facts: ChainFacts, usage: ToolUsageFacts): ChainFacts => ({
  ...facts,
  ...usage,
  webSearchCalls: facts.webSearchCalls + usage.webSearchCalls,
});

const usedClause = (usedApps: string[], totalCalls: number, explicitSingleCount = false) => {
  if (usedApps.length > 1) {
    return m.agents_activity_summary_used_apps_across({
      names: formatNameList(usedApps),
      totalCalls,
    });
  }

  const app = usedApps[0] ?? "";

  if (totalCalls > 1) return m.agents_activity_summary_used_app_times({ app, totalCalls });

  return explicitSingleCount
    ? m.agents_activity_summary_used_app_once({ app })
    : m.agents_activity_summary_used_app({ app });
};

const appClauses = (
  { usedApps, totalCalls, connectedApps }: ChainFacts,
  explicitSingleCount = false,
) => {
  if (connectedApps.length === 1 && usedApps.length === 1 && connectedApps[0] === usedApps[0]) {
    return [
      m.agents_activity_summary_connected_then_used({
        app: connectedApps[0] ?? "",
        count: totalCalls,
      }),
    ];
  }

  return [
    ...(connectedApps.length > 0
      ? [m.agents_activity_summary_connected_apps({ names: formatNameList(connectedApps) })]
      : []),
    ...(usedApps.length > 0 ? [usedClause(usedApps, totalCalls, explicitSingleCount)] : []),
  ];
};

interface QuestionClauseOptions {
  count: number;
  addressed: boolean;
}

const questionClause = ({ count, addressed }: QuestionClauseOptions) => {
  if (count <= 0) return [];

  return [
    addressed
      ? m.agents_activity_summary_asked_you_questions({ count })
      : m.agents_activity_summary_asked_questions({ count }),
  ];
};

const subagentClause = ({ subagentCount = 0 }: ChainFacts) =>
  subagentCount > 0 ? [m.agents_activity_summary_ran_subagents({ count: subagentCount })] : [];

const joinClauses = (clauses: string[]) => {
  if (clauses.length < 3) return clauses.join(", ");

  return m.agents_activity_name_list_many({
    leading: clauses.slice(0, -1).join(", "),
    last: clauses.at(-1) ?? "",
  });
};

const capitalize = (sentence: string) =>
  `${sentence.slice(0, 1).toUpperCase()}${sentence.slice(1)}`;

const webSearchSentence = (count: number) =>
  count === 1
    ? m.agents_activity_web_searched_once()
    : m.agents_activity_web_searched_times({ totalCalls: count });

interface WebSearchSummaryOptions {
  leading?: string;
  facts: ChainFacts;
  trailingClauses: string[];
}

const webSearchSummary = ({ leading, facts, trailingClauses }: WebSearchSummaryOptions) =>
  [
    leading,
    webSearchSentence(facts.webSearchCalls),
    trailingClauses.length > 0 ? `${capitalize(joinClauses(trailingClauses))}.` : undefined,
  ]
    .filter((sentence) => sentence !== undefined)
    .join(" ");

export const getChainSummary = (facts: ChainFacts, line: WorkingLine) => {
  const { durationMs, questionCount } = facts;
  if (facts.webSearchCalls > 0) {
    const leading =
      durationMs !== undefined && durationMs > 0
        ? m.agents_activity_summary_done_for_sentence({
            done: line.done,
            duration: formatDuration(durationMs),
          })
        : undefined;
    const trailingClauses = [
      ...subagentClause(facts),
      ...appClauses(facts, true),
      ...questionClause({ count: questionCount, addressed: true }),
    ];

    return webSearchSummary({ leading, facts, trailingClauses });
  }
  const clauses = [
    ...(durationMs !== undefined && durationMs > 0
      ? [
          m.agents_activity_summary_done_for_clause({
            done: lowerFirst(line.done),
            duration: formatDuration(durationMs),
          }),
        ]
      : []),
    ...subagentClause(facts),
    ...appClauses(facts),
    ...questionClause({ count: questionCount, addressed: true }),
  ];

  if (clauses.length === 0) return m.agents_activity_summary_done_on_it({ done: line.done });

  const sentence = joinClauses(clauses);

  return `${sentence.slice(0, 1).toUpperCase()}${sentence.slice(1)}.`;
};

export const getRunSummary = (facts: ChainFacts) => {
  const { durationMs, questionCount } = facts;
  const done =
    durationMs !== undefined && durationMs > 0
      ? m.agents_activity_summary_done_in({ duration: formatDuration(durationMs) })
      : m.agents_activity_summary_done();
  const clauses = [
    ...subagentClause(facts),
    ...appClauses(facts),
    ...questionClause({ count: questionCount, addressed: false }),
  ];

  if (facts.webSearchCalls > 0) {
    const webSearchClauses = [
      ...subagentClause(facts),
      ...appClauses(facts, true),
      ...questionClause({ count: questionCount, addressed: false }),
    ];

    return webSearchSummary({ leading: done, facts, trailingClauses: webSearchClauses });
  }
  if (clauses.length === 0) return done;

  return `${done} ${capitalize(joinClauses(clauses))}.`;
};

export const getFailedSummary = (durationMs?: number) =>
  durationMs !== undefined && durationMs > 0
    ? m.agents_activity_summary_failed_after({ duration: formatDuration(durationMs) })
    : m.agents_activity_summary_failed();
