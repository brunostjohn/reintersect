<script lang="ts">
  import type { ExecuteRun } from "./types";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import {
    BorderBeam,
    Button,
    blobatarHue,
    cn,
    DropdownContextMenu,
    Timestamp,
  } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { resolve } from "$app/paths";
  import { useGenerationControl } from "$lib/components/agents/hooks/useGenerationControl.svelte";
  import {
    formatDuration,
    getFailedSummary,
    getRunSummary,
  } from "$lib/components/agents/messages/chainSummary";
  import { getToolUsage } from "$lib/components/agents/parts/activity";
  import { useToolkitNames } from "$lib/components/agents/parts/useToolkitNames.svelte";
  import { useToolProviders } from "$lib/components/agents/parts/useToolProviders.svelte";
  import AgentAvatar from "$lib/components/agents/rows/AgentAvatar.svelte";
  import {
    formatAgentModelName,
    providerIconFor,
  } from "$lib/components/agents/rows/conversationMeta";
  import { claimConversationPrefetch } from "$lib/components/agents/rows/rowPrefetch";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";
  import { useAgentNoun } from "$lib/preferences";
  import AgentConversationPrefetches from "$lib/prefetches/AgentConversationPrefetches.svelte";
  import { testIdProps } from "$lib/utils";
  import AgentRunMenuItems from "./AgentRunMenuItems.svelte";
  import AgentRunStateLine from "./AgentRunStateLine.svelte";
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

  /** Spread of the beam's hue drift either side of the agent's own colour, in degrees. */
  const BEAM_HUE_RANGE_DEGREES = 70;

  const STARTING_LINE = { text: "Starting…", key: "starting" };

  interface Props {
    run: ExecuteRun;
    postId: string;
    teamId: string;
    onDelete: (conversationId: string) => void;
  }

  const { run, postId, teamId, onDelete }: Props = $props();

  const agentNoun = useAgentNoun();

  let prefetchArmed = $state(false);

  const latchPrefetch = () => {
    if (!claimConversationPrefetch(run.id)) return;

    prefetchArmed = true;
  };

  const zeroMessage = $derived(getLastAssistantMessage(run));
  const watch = useRunStreamWatch({
    conversationId: () => run.id,
    ongoingStreamId: () => run.ongoingStreamId,
    seed: () => zeroMessage,
  });
  const message = $derived(watch.message ?? zeroMessage);

  let nowMs = $state(Date.now());
  let latchedMs = $state(0);
  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);

  const phase = $derived(getRunPhase({ run, lastMessage: message, nowMs }));
  const turnActive = $derived(phase === "queued" || phase === "running");
  const outcome = $derived(turnActive ? undefined : getRunOutcome(message));

  $effect(() => {
    if (!turnActive) return;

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

  const generation = useGenerationControl(() => ({
    chat: watch.chat,
    stopLocal: watch.stopReading,
    conversationId: run.id,
    ongoingStreamId: run.ongoingStreamId,
    isPendingGeneration: phase === "queued",
  }));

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
        return blockedLine ?? { text: "Needs an answer", key: "awaiting" };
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

  const ownerName = $derived(userDisplayName(run.member?.user));
  const modelName = $derived(formatAgentModelName(run.modelId));
  const ProviderIcon = $derived(providerIconFor(run.modelProvider));

  // Svelte parses a brace inside a plain attribute value as an expression, so the arbitrary
  // hover variants have to reach the markup as a JavaScript string.
  const HOVER_UNLESS_MENU =
    "[@media(hover:hover){&:hover:not(:has([data-run-menu]:hover))}]:bg-muted/40";

  const rowClass = $derived(
    cn(
      "relative flex items-center gap-2 rounded-lg border border-border px-2.5 py-2 transition-colors",
      HOVER_UNLESS_MENU,
      turnActive
        ? "bg-card"
        : "bg-card/60 group-data-[runs-active]/runs:bg-card/60 group-data-[runs-active]/runs:backdrop-blur-md",
    ),
  );
</script>

{#snippet row()}
  <div data-run-row class={rowClass}>
    <a
      href={resolve(`/agents/${run.id}`)}
      class="flex min-w-0 flex-1 items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      data-run-phase={phase}
      data-run-outcome={outcome?.kind}
      title={[ownerName, modelName].filter(Boolean).join(" · ")}
      onpointerenter={latchPrefetch}
      onfocusin={latchPrefetch}
      {...testIdProps("agentRunCard")}
    >
      <AgentAvatar conversationId={run.id} isGenerating={turnActive} class="size-7 shrink-0" />

      {#if ProviderIcon}
        <ProviderIcon
          class="hidden size-3.5 shrink-0 text-muted-foreground @sm:inline"
          aria-label={modelName}
        />
      {/if}

      <AgentRunStateLine
        {phase}
        label={line.text}
        labelKey={line.key}
        {elapsed}
        {outcome}
        class="flex-1 mr-auto w-full"
      />

      <RowAvatar
        memberId={run.memberId}
        user={run.member?.user ?? null}
        class="size-4 shrink-0"
        placeholderClass="text-[8px]"
      />

      <span class="hidden shrink-0 text-[13px] leading-5 text-muted-foreground @md:inline">
        {ownerName}
      </span>

      <Timestamp
        time={run.createdAt}
        size="xs"
        class="shrink-0 whitespace-nowrap tabular-nums @md:min-w-12 @md:max-w-24 @md:w-full @md:flex @md:items-center @md:justify-center"
      />
    </a>

    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          size="icon"
          data-run-menu
          aria-label="{agentNoun.title} run actions"
          class="size-6 shrink-0 rounded-md text-muted-foreground"
        >
          <Ellipsis class="size-4" />
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </div>
{/snippet}

<!-- biome-ignore lint/a11y/noStaticElementInteractions: propagation guard, not a control -->
<div class="contents" role="presentation" oncontextmenu={(event) => event.stopPropagation()}>
  <DropdownContextMenu.Root exclusive bind:dropdownOpen bind:contextMenuOpen>
    <DropdownContextMenu.Area
      class={cn("group/run group/agent relative block", turnActive ? "z-0" : "z-10")}
    >
      <BorderBeam
        size="pulse-outside"
        colorVariant="ocean"
        theme="auto"
        active={turnActive}
        anchorHue={blobatarHue(run.id)}
        hueRange={BEAM_HUE_RANGE_DEGREES}
        strength={0.85}
        class="[--beam-bloom-blur:12px] [--beam-core-blur:3px]"
      >
        {@render row()}
      </BorderBeam>
    </DropdownContextMenu.Area>

    {#if dropdownOpen || contextMenuOpen}
      <AgentRunMenuItems
        {run}
        {postId}
        {teamId}
        {phase}
        onStop={() => void generation.stop()}
        onDelete={() => onDelete(run.id)}
      />
    {/if}
  </DropdownContextMenu.Root>
</div>

{#if prefetchArmed}
  <AgentConversationPrefetches id={run.id} originPostId={postId} />
{/if}
