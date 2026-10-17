<script lang="ts">
  import type { ExecuteRun } from "./types";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import {
    BorderBeam,
    Button,
    blobatarHue,
    cn,
    DropdownContextMenu,
    Timestamp,
  } from "@reintersect/ui";
  import { conversationTurnState } from "@reintersect/zero/helpers";
  import { resolve } from "$app/paths";
  import { agentKindName } from "$lib/components/agents/composer/agentKind";
  import { useGenerationControl } from "$lib/components/agents/hooks/useGenerationControl.svelte";
  import AgentAvatar from "$lib/components/agents/rows/AgentAvatar.svelte";
  import AgentKindChip from "$lib/components/agents/rows/AgentKindChip.svelte";
  import {
    formatAgentModelName,
    providerIconFor,
  } from "$lib/components/agents/rows/conversationMeta";
  import { IdentityName } from "$lib/components/identity";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";
  import { useAgentNoun } from "$lib/preferences";
  import { useAgentConversationPrefetchIntent } from "$lib/prefetches/useAgentConversationPrefetch.svelte";
  import { testIdProps } from "$lib/utils";
  import AgentRunMenuItems from "./AgentRunMenuItems.svelte";
  import AgentRunStateLine from "./AgentRunStateLine.svelte";
  import { useAgentRunActivity } from "./useAgentRunActivity.svelte";

  /** Spread of the beam's hue drift either side of the agent's own colour, in degrees. */
  const BEAM_HUE_RANGE_DEGREES = 70;

  interface Props {
    run: ExecuteRun;
    postId?: string;
    teamId?: string;
    onDelete: (conversationId: string) => void;
    live?: boolean;
    surface?: "post" | "reply";
  }

  const { run, postId, teamId, onDelete, live = true, surface = "post" }: Props = $props();

  const agentNoun = useAgentNoun();

  const prefetch = useAgentConversationPrefetchIntent(() => ({
    id: run.id,
    origin: run,
    enabled: live,
  }));
  const activity = useAgentRunActivity(() => run, { live: () => live });
  const generation = useGenerationControl(() => ({
    chat: activity.watch.chat,
    stopLocal: activity.watch.stopReading,
    conversationId: run.id,
    ongoingStreamId: conversationTurnState(run).ongoingStreamId,
    isPendingGeneration: activity.phase === "queued",
  }));

  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);

  const harness = $derived(run.conversationType !== "reintersect");
  const ownerName = $derived(userDisplayName(run.member?.user, ""));
  const agentName = $derived(harness ? agentKindName(run.conversationType) : undefined);
  const modelName = $derived(formatAgentModelName(run.modelId));
  const ProviderIcon = $derived(harness ? undefined : providerIconFor(run.modelProvider));

  // Svelte parses a brace inside a plain attribute value as an expression, so the arbitrary
  // hover variants have to reach the markup as a JavaScript string. The tint is an inset
  // shadow rather than a background colour so it layers over the row's opaque fill: a
  // translucent background would let the beam glow behind the row bleed through on hover.
  const HOVER_UNLESS_MENU =
    "[@media(hover:hover){&:hover:not(:has([data-run-menu]:hover))}]:shadow-[inset_0_0_0_100vmax_hsl(var(--muted)/0.4)]";

  const POST_ROW_STATE = {
    active: "bg-card",
    idle: "group-data-[runs-active]/runs:bg-card/60 group-data-[runs-active]/runs:backdrop-blur-md",
  };

  // The beam's glow paints behind the row, so the row must be opaque or the light shows
  // through it. Replies sit on the thread surface, so fill with exactly that colour.
  const REPLY_ROW_STATE = "bg-[var(--thread-surface,hsl(var(--background)))]";

  const postRowState = $derived(activity.turnActive ? POST_ROW_STATE.active : POST_ROW_STATE.idle);
  const rowState = $derived(surface === "reply" ? REPLY_ROW_STATE : postRowState);

  const rowClass = $derived(
    cn(
      "relative flex items-center gap-2 rounded-lg border border-border px-2.5 py-2 transition-[color,background-color,border-color,box-shadow]",
      HOVER_UNLESS_MENU,
      rowState,
    ),
  );
</script>

{#snippet row()}
  <div data-run-row class={rowClass}>
    <a
      href={resolve(`/agents/${run.id}`)}
      class="flex min-w-0 flex-1 items-center gap-2 rounded-md after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
      data-run-phase={activity.phase}
      data-run-outcome={activity.outcome?.kind}
      title={[ownerName, agentName, modelName].filter(Boolean).join(" · ")}
      {@attach live ? prefetch.intent : undefined}
      {...testIdProps("agentRunCard")}
    >
      <AgentAvatar conversationId={run.id} class="size-7 shrink-0" />

      <AgentKindChip agent={run.conversationType} collapsible />

      {#if ProviderIcon}
        <ProviderIcon
          class="hidden size-3.5 shrink-0 text-muted-foreground @sm:inline"
          aria-label={modelName}
        />
      {/if}

      <AgentRunStateLine
        phase={activity.phase}
        label={activity.line.text}
        labelKey={activity.line.key}
        elapsed={activity.elapsed}
        outcome={activity.outcome}
        {surface}
        class="flex-1 mr-auto w-full"
      />

      <RowAvatar
        sizes="16px"
        memberId={run.memberId}
        user={run.member?.user ?? null}
        class="size-4 shrink-0"
        placeholderClass="text-[8px]"
      />

      <span class="hidden shrink-0 text-[13px] leading-5 text-muted-foreground @md:inline">
        <IdentityName name={ownerName} />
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
          aria-label={m.circles_run_actions_menu_label({ nounTitle: agentNoun.title })}
          class="relative z-10 size-6 shrink-0 rounded-md text-muted-foreground"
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
      class={cn(
        "group/run group/agent relative block",
        activity.turnActive ? "z-0" : "z-10",
      )}
    >
      <BorderBeam
        size="pulse-outside"
        colorVariant="ocean"
        theme="auto"
        active={activity.turnActive && live}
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
        phase={activity.phase}
        onStop={() => void generation.stop()}
        onDelete={() => onDelete(run.id)}
      />
    {/if}
  </DropdownContextMenu.Root>
</div>
