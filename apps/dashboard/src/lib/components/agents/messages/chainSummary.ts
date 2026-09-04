import type { AgentMessageTiming } from "@reintersect/background-jobs/ai";
import type { WorkingLine } from "$lib/components/agents/workingLines";
import { Array } from "effect";
import { formatNameList } from "$lib/components/agents/parts/activity";
import { lowerFirst, ongoingLabel, pluralize } from "$lib/components/agents/parts/sentence";

const TICK_MS = 1000;

interface ChainTickOptions {
  timing?: AgentMessageTiming;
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

interface ChainDurationOptions {
  timing?: AgentMessageTiming;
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
    (total, step) => total + Math.max(0, step.finishedAt - step.startedAt),
  );
  const lastStep = steps.at(-1);
  const openStepStartedAt =
    lastStep !== undefined && lastStep.finishedAt <= lastStep.startedAt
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

  if (seconds < 60) return `${seconds}s`;

  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;

  return remainder === 0 ? `${minutes}m` : `${minutes}m ${remainder}s`;
};

export const formatWorkingLabel = (line: WorkingLine, elapsedMs?: number) =>
  elapsedMs === undefined || elapsedMs < 1000
    ? ongoingLabel(line.active)
    : `${ongoingLabel(line.active)} (${formatDuration(elapsedMs)})`;

export interface ChainFacts {
  durationMs?: number;
  usedApps: string[];
  totalCalls: number;
  webSearchCalls: number;
  connectedApps: string[];
  questionCount: number;
}

const countedTimes = (count: number) => (count === 1 ? "once" : `${count} times`);

const usedClause = (usedApps: string[], totalCalls: number, explicitSingleCount = false) => {
  if (usedApps.length > 1) {
    return `used ${formatNameList(usedApps)} across ${totalCalls} calls`;
  }

  if (totalCalls > 1) return `used ${usedApps[0]} ${totalCalls} times`;

  return explicitSingleCount ? `used ${usedApps[0]} once` : `used ${usedApps[0]}`;
};

const appClauses = (
  { usedApps, totalCalls, connectedApps }: ChainFacts,
  explicitSingleCount = false,
) => {
  if (connectedApps.length === 1 && usedApps.length === 1 && connectedApps[0] === usedApps[0]) {
    return [`connected ${connectedApps[0]}, then used it ${countedTimes(totalCalls)}`];
  }

  return [
    ...(connectedApps.length > 0 ? [`connected ${formatNameList(connectedApps)}`] : []),
    ...(usedApps.length > 0 ? [usedClause(usedApps, totalCalls, explicitSingleCount)] : []),
  ];
};

interface QuestionClauseOptions {
  count: number;
  addressed: boolean;
}

const questionClause = ({ count, addressed }: QuestionClauseOptions) =>
  count > 0 ? [`asked ${addressed ? "you " : ""}${pluralize(count, "question")}`] : [];

const joinClauses = (clauses: string[]) => {
  if (clauses.length < 3) return clauses.join(", ");

  return `${clauses.slice(0, -1).join(", ")}, and ${clauses.at(-1)}`;
};

const capitalize = (sentence: string) =>
  `${sentence.slice(0, 1).toUpperCase()}${sentence.slice(1)}`;

const webSearchSentence = (count: number) =>
  count === 1 ? "Searched the web." : `Searched the web ${count} times.`;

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
        ? `${line.done} for ${formatDuration(durationMs)}.`
        : undefined;
    const trailingClauses = [
      ...appClauses(facts, true),
      ...questionClause({ count: questionCount, addressed: true }),
    ];

    return webSearchSummary({ leading, facts, trailingClauses });
  }
  const clauses = [
    ...(durationMs !== undefined && durationMs > 0
      ? [`${lowerFirst(line.done)} for ${formatDuration(durationMs)}`]
      : []),
    ...appClauses(facts),
    ...questionClause({ count: questionCount, addressed: true }),
  ];

  if (clauses.length === 0) return `${line.done} on it.`;

  const sentence = joinClauses(clauses);

  return `${sentence.slice(0, 1).toUpperCase()}${sentence.slice(1)}.`;
};

export const getRunSummary = (facts: ChainFacts) => {
  const { durationMs, questionCount } = facts;
  const done =
    durationMs !== undefined && durationMs > 0 ? `Done in ${formatDuration(durationMs)}.` : "Done.";
  const clauses = [
    ...appClauses(facts),
    ...questionClause({ count: questionCount, addressed: false }),
  ];

  if (facts.webSearchCalls > 0) {
    const webSearchClauses = [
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
    ? `Failed after ${formatDuration(durationMs)}.`
    : "Failed.";
