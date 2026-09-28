import type { AgentRunActivityInput } from "./types";
import { m } from "@reintersect/copy/messages";
import { untrack } from "svelte";
import {
  formatDuration,
  getFailedSummary,
  getRunSummary,
} from "$lib/components/agents/messages/chainSummary";
import { getToolUsage } from "$lib/components/agents/parts/activity";
import { useToolkitNames } from "$lib/components/agents/parts/useToolkitNames.svelte";
import { useToolProviders } from "$lib/components/agents/parts/useToolProviders.svelte";
import {
  getBlockedLine,
  getLatestActivity,
  getLatestProgressLine,
  getPendingClientTool,
  getRunDurationMs,
  getRunFacts,
  getRunTickDelayMs,
} from "./runActivity";
import { getLastAssistantMessage, getRunOutcome, getRunPhase } from "./runPhase";
import { useRunStreamWatch } from "./runStreamWatcher.svelte";

const STARTING_LINE = { text: m.circles_run_starting(), key: "starting" };

interface UseAgentRunActivityOptions {
  live?: () => boolean;
}

export const useAgentRunActivity = (
  getRun: () => AgentRunActivityInput,
  { live = () => true }: UseAgentRunActivityOptions = {},
) => {
  const run = $derived(getRun());
  const zeroMessage = $derived(getLastAssistantMessage(run));
  const watch = useRunStreamWatch({
    conversationId: () => getRun().id,
    ongoingStreamId: () => (live() ? getRun().ongoingStreamId : null),
    seed: () => zeroMessage,
  });
  const message = $derived(watch.message ?? zeroMessage);

  let nowMs = $state(Date.now());
  let latchedMs = $state(0);

  const phase = $derived(getRunPhase({ run, lastMessage: message, nowMs }));
  const turnActive = $derived(phase === "queued" || phase === "running");
  const outcome = $derived(turnActive ? undefined : getRunOutcome(message));

  $effect(() => {
    if (!(turnActive && live())) return;

    const scheduledFromMs = nowMs;
    const delayMs = untrack(() =>
      getRunTickDelayMs({ message, fallbackStartedAt: run.createdAt, nowMs: scheduledFromMs }),
    );
    const timer = setTimeout(() => (nowMs = Date.now()), delayMs);

    return () => clearTimeout(timer);
  });

  const measuredMs = $derived(
    getRunDurationMs({
      message,
      fallbackStartedAt: run.createdAt,
      runningAtMs: turnActive ? nowMs : undefined,
    }) ?? 0,
  );

  $effect(() => {
    if (measuredMs > untrack(() => latchedMs)) latchedMs = measuredMs;
  });

  const displayedMs = $derived(Math.max(latchedMs, measuredMs));
  const facts = $derived(getRunFacts(message));
  const toolProviders = useToolProviders(() => facts.toolSlugs);
  const toolUsage = $derived(getToolUsage(toolProviders.entries));
  const connectedToolkits = useToolkitNames(() => facts.connectedSlugs);
  const pendingTool = $derived(getPendingClientTool(message));
  const pendingConnectionSlug = $derived(
    pendingTool?.type === "tool-createConnection" ? pendingTool.input?.toolkitSlug : undefined,
  );
  const blockedToolkit = useToolkitNames(() =>
    pendingConnectionSlug === undefined ? [] : [pendingConnectionSlug],
  );
  const blockedLine = $derived(
    pendingTool === undefined
      ? undefined
      : getBlockedLine({ part: pendingTool, toolkitName: blockedToolkit.names[0] }),
  );
  const runningLine = $derived.by(() => {
    const progress = getLatestProgressLine(message);

    if (progress !== undefined) return { text: progress, key: progress };

    const activity = getLatestActivity({
      message,
      entries: toolProviders.entries,
      metadataReady: toolProviders.ready,
      toolkitName: connectedToolkits.nameFor,
    })?.label;

    return activity === undefined ? STARTING_LINE : { text: activity, key: activity };
  });
  const elapsed = $derived(
    turnActive && displayedMs >= 1000 ? formatDuration(displayedMs) : undefined,
  );
  const line = $derived.by(() => {
    switch (phase) {
      case "queued":
        return STARTING_LINE;
      case "running":
        return runningLine;
      case "awaiting":
        return blockedLine ?? { text: m.circles_run_needs_answer(), key: "awaiting" };
      case "failed":
        return { text: getFailedSummary(displayedMs), key: "failed" };
      case "settled": {
        const text =
          outcome?.sentence ??
          getRunSummary({
            durationMs: displayedMs,
            usedApps: toolUsage.connectedAppProviders.map(({ name }) => name),
            totalCalls: toolUsage.connectedAppCalls,
            webSearchCalls: toolUsage.webSearchCalls,
            connectedApps: connectedToolkits.connectedNames,
            questionCount: facts.questionCount,
          });

        return { text, key: `settled:${text}` };
      }
    }
  });

  return {
    get watch() {
      return watch;
    },
    get message() {
      return message;
    },
    get phase() {
      return phase;
    },
    get turnActive() {
      return turnActive;
    },
    get outcome() {
      return outcome;
    },
    get displayedMs() {
      return displayedMs;
    },
    get line() {
      return line;
    },
    get elapsed() {
      return elapsed;
    },
  };
};
