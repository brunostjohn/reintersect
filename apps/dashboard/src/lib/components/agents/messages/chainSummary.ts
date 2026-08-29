import type { AgentMessageTiming } from "@reintersect/background-jobs/ai";
import type { WorkingLine } from "$lib/components/agents/workingLines";
import { Array } from "effect";
import { formatNameList } from "$lib/components/agents/parts/activity";
import { lowerFirst } from "$lib/components/agents/parts/sentence";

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
    ? `${line.active}...`
    : `${line.active}... (${formatDuration(elapsedMs)})`;

export interface ChainFacts {
  durationMs?: number;
  usedApps: string[];
  totalCalls: number;
  connectedApps: string[];
  questionCount: number;
}

const countedTimes = (count: number) => (count === 1 ? "once" : `${count} times`);

const usedClause = (usedApps: string[], totalCalls: number) => {
  if (usedApps.length > 1) {
    return `used ${formatNameList(usedApps)} across ${totalCalls} calls`;
  }

  return totalCalls > 1 ? `used ${usedApps[0]} ${totalCalls} times` : `used ${usedApps[0]}`;
};

const appClauses = ({ usedApps, totalCalls, connectedApps }: ChainFacts) => {
  if (connectedApps.length === 1 && usedApps.length === 1 && connectedApps[0] === usedApps[0]) {
    return [`connected ${connectedApps[0]}, then used it ${countedTimes(totalCalls)}`];
  }

  return [
    ...(connectedApps.length > 0 ? [`connected ${formatNameList(connectedApps)}`] : []),
    ...(usedApps.length > 0 ? [usedClause(usedApps, totalCalls)] : []),
  ];
};

const joinClauses = (clauses: string[]) => {
  if (clauses.length < 3) return clauses.join(", ");

  return `${clauses.slice(0, -1).join(", ")}, and ${clauses.at(-1)}`;
};

export const getChainSummary = (facts: ChainFacts, line: WorkingLine) => {
  const { durationMs, questionCount } = facts;
  const clauses = [
    ...(durationMs !== undefined && durationMs > 0
      ? [`${lowerFirst(line.done)} for ${formatDuration(durationMs)}`]
      : []),
    ...appClauses(facts),
    ...(questionCount > 0
      ? [`asked you ${questionCount} question${questionCount === 1 ? "" : "s"}`]
      : []),
  ];

  if (clauses.length === 0) return `${line.done} on it.`;

  const sentence = joinClauses(clauses);

  return `${sentence.slice(0, 1).toUpperCase()}${sentence.slice(1)}.`;
};

const capitalize = (sentence: string) =>
  `${sentence.slice(0, 1).toUpperCase()}${sentence.slice(1)}`;

export const getRunSummary = (facts: ChainFacts) => {
  const { durationMs, questionCount } = facts;
  const done =
    durationMs !== undefined && durationMs > 0 ? `Done in ${formatDuration(durationMs)}.` : "Done.";
  const clauses = [
    ...appClauses(facts),
    ...(questionCount > 0
      ? [`asked ${questionCount} question${questionCount === 1 ? "" : "s"}`]
      : []),
  ];

  if (clauses.length === 0) return done;

  return `${done} ${capitalize(joinClauses(clauses))}.`;
};

export const getFailedSummary = (durationMs?: number) =>
  durationMs !== undefined && durationMs > 0
    ? `Failed after ${formatDuration(durationMs)}.`
    : "Failed.";
