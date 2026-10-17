import type { AgentRunActivityInput } from "./types";
import { m } from "@reintersect/copy/messages";
import { conversationTurnState } from "@reintersect/zero/helpers";
import { Option } from "effect";
import { untrack } from "svelte";
import {
  getPendingConnectionSlug,
  getPendingConnector,
} from "$lib/components/agents/integrations/connectionActivity";
import {
  formatDuration,
  getFailedSummary,
  getRunSummary,
} from "$lib/components/agents/messages/chainSummary";
import { getToolUsage } from "$lib/components/agents/parts/activity";
import { useToolkitNames } from "$lib/components/agents/parts/useToolkitNames.svelte";
import { useToolProviders } from "$lib/components/agents/parts/useToolProviders.svelte";
import { useIntegrationInstalledApps } from "$lib/components/editor/adapters/integrationApps.svelte";
import {
  getBlockedLine,
  getRunDurationMs,
  getRunFacts,
  getRunningLine,
  getRunTickDelayMs,
} from "./runActivity";
import { getLastAssistantMessage, getLastTranscriptSummary, getRunPhase } from "./runPhase";
import { useRunStreamWatch } from "./runStreamWatcher.svelte";
import { getRunWaitingLine } from "./runWaitingLine";
import { useRunWaiting } from "./useRunWaiting.svelte";

const STARTING_LINE = { text: m.circles_run_starting(), key: "starting" };

interface UseAgentRunActivityOptions {
  live?: () => boolean;
}

export const useAgentRunActivity = (
  getRun: () => AgentRunActivityInput,
  { live = () => true }: UseAgentRunActivityOptions = {},
) => {
  const run = $derived(getRun());
  const turn = $derived(conversationTurnState(run));
  const summary = $derived(getLastTranscriptSummary(run));
  const zeroMessage = $derived(getLastAssistantMessage(run));
  const watch = useRunStreamWatch({
    conversationId: () => getRun().id,
    ongoingStreamId: () => (live() ? turn.ongoingStreamId : null),
    seed: () => zeroMessage,
  });
  const message = $derived(watch.message ?? zeroMessage);
  const waiting = useRunWaiting({
    message: () => message,
    approvals: () => getRun().toolApprovals,
  });

  let nowMs = $state(Date.now());
  let latchedMs = $state(0);

  const phase = $derived(
    getRunPhase({ run: turn, summary, nowMs, waitsOnMember: Option.isSome(waiting.wait) }),
  );
  const turnActive = $derived(phase === "queued" || phase === "running");
  const outcome = $derived(turnActive ? undefined : (summary?.outcome ?? undefined));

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
  const facts = $derived(getRunFacts({ message, summary, conversationType: run.conversationType }));
  const toolProviders = useToolProviders(() => facts.toolSlugs);
  const toolUsage = $derived(getToolUsage(toolProviders.entries));
  const connectedToolkits = useToolkitNames(() => facts.connectedSlugs);
  const pendingTool = $derived(summary?.pendingClientTools[0]);
  const pendingConnectionSlug = $derived(getPendingConnectionSlug(pendingTool));
  const pendingConnector = $derived(getPendingConnector(pendingTool));
  const blockedToolkit = useToolkitNames(() =>
    pendingConnectionSlug === undefined ? [] : [pendingConnectionSlug],
  );
  const integrations = useIntegrationInstalledApps();
  const blockedLine = $derived(
    pendingTool === undefined
      ? undefined
      : getBlockedLine({
          tool: pendingTool,
          toolkitName: blockedToolkit.names[0],
          ...(pendingConnector === undefined
            ? {}
            : { connectorName: integrations?.connectorNameOf(pendingConnector.connectorId) }),
        }),
  );
  const waitingLine = $derived(
    Option.getOrUndefined(
      Option.map(waiting.wait, (wait) =>
        getRunWaitingLine({ wait, connectorName: integrations?.connectorNameOf }),
      ),
    ),
  );
  const runningLine = $derived.by(() => {
    const text = getRunningLine({
      message,
      summary,
      conversationType: run.conversationType,
      entries: toolProviders.entries,
      metadataReady: toolProviders.ready,
      toolkitName: connectedToolkits.nameFor,
      connectorName: integrations?.connectorNameOf,
      integrationNames: integrations?.namesFor,
    });

    return text === undefined ? STARTING_LINE : { text, key: text };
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
        return (
          waitingLine ?? blockedLine ?? { text: m.circles_run_needs_answer(), key: "awaiting" }
        );
      case "failed":
        return { text: getFailedSummary(displayedMs), key: "failed" };
      case "settled": {
        const text =
          outcome?.sentence ??
          getRunSummary({
            durationMs: displayedMs,
            usedApps: toolUsage.connectedAppProviders.map(({ name }) => name),
            totalCalls: toolUsage.connectedAppCalls,
            webSearchCalls: toolUsage.webSearchCalls + facts.webSearchCalls,
            connectedApps: connectedToolkits.connectedNames,
            questionCount: facts.questionCount,
            subagentCount: facts.subagentCount,
          });

        return { text, key: `settled:${text}` };
      }
    }
  });

  return {
    get watch() {
      return watch;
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
