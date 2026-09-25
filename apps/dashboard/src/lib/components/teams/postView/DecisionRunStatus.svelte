<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import CircleDashed from "@lucide/svelte/icons/circle-dashed";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { Button, Collapsible, cn, Shimmer, useTimestamp } from "@reintersect/ui";
  import { testIdProps } from "$lib/utils";
  import { useDecisionBlockContext } from "./decisionBlockContext.svelte";

  interface Props {
    cancellable?: boolean;
    docked?: boolean;
    embedded?: boolean;
    open?: boolean;
  }

  let {
    cancellable = false,
    docked = false,
    embedded = false,
    open = $bindable(false),
  }: Props = $props();

  const view = useDecisionBlockContext();
  const latestRun = $derived(view.latestRun);

  const STAGES = [
    { id: "gathering", label: m.circles_decision_stage_gathering() },
    { id: "extracting", label: m.circles_decision_stage_extracting() },
    { id: "composing", label: m.circles_decision_stage_composing() },
  ] as const;

  const getStageState = (index: number, activeIndex: number) => {
    if (index < activeIndex) return "complete";
    if (index === activeIndex) return "active";
    return "next";
  };

  const activeStageIndex = $derived.by(() => {
    switch (latestRun?.status) {
      case "extracting":
        return 1;
      case "composing":
        return 2;
      default:
        return 0;
    }
  });
  const stages = $derived(
    STAGES.map((stage, index) => ({
      ...stage,
      state: getStageState(index, activeStageIndex),
    })),
  );
  const activeStep = $derived(STAGES[activeStageIndex]?.label.toLocaleLowerCase());
  const requesterName = $derived(
    userDisplayName(latestRun?.requestedByMember?.user, m.circles_member_fallback()),
  );
  const latestRunDate = $derived(new Date(latestRun?.createdAt ?? 0));
  const latestRunTimestamp = useTimestamp(() => ({ time: latestRunDate }));
  const insufficient = $derived(latestRun?.status === "insufficient");
  const failureTitle = $derived.by(() => {
    if (docked) return m.circles_decision_update_failed();
    if (insufficient) return m.circles_decision_insufficient();
    return m.circles_decision_failed();
  });
</script>

{#if view.isPending && latestRun && latestRun.status !== "publishing"}
  <Collapsible.Root
    {...testIdProps("decisionPending")}
    role="status"
    aria-live="polite"
    aria-atomic="true"
    bind:open
    class={cn(
      "decision-run-card group/decision-run relative px-4 py-3",
      !embedded && "border border-brand-500/25 bg-card",
      !embedded && (docked ? "rounded-t-xl rounded-b-none" : "rounded-xl"),
    )}
  >
    {#if !embedded}
      <span class="decision-run-glow" aria-hidden="true"></span>
    {/if}
    <div class="flex items-center gap-2">
      <Collapsible.Trigger
        class="flex min-w-0 flex-1 cursor-pointer items-center text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <span
          class={cn(
            "decision-header-pulse-slot",
            open && "decision-header-pulse-slot-open",
          )}
          aria-hidden="true"
        >
          <span class={cn("size-2 rounded-full bg-brand-500", !open && "decision-run-dot")}></span>
        </span>
        <Shimmer
          as="span"
          active
          class="mr-2 shrink-0 text-[13px] font-medium text-muted-foreground"
        >
          {docked ? m.circles_decision_updating() : m.circles_decision_resolving()}
        </Shimmer>
        <span class="min-w-0 truncate text-[13px] text-muted-foreground">{activeStep}</span>
        <ChevronDown
          class="ml-1 size-3.5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]/decision-run:rotate-180 motion-reduce:transition-none"
        />
      </Collapsible.Trigger>
      {#if view.enabled && cancellable}
        <Button
          variant="ghost"
          size="sm"
          class="-my-1 h-7 shrink-0 px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          disabled={view.removing}
          onclick={() => view.cancelPending()}
        >
          {m.common_actions_cancel()}
        </Button>
      {/if}
    </div>

    <Collapsible.Content
      class="decision-run-content overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=closed]:opacity-0 data-[state=open]:animate-collapsible-down"
    >
      <div class="ml-1 mt-3 flex flex-col">
        {#each stages as stage, index (stage.id)}
          <div class="flex items-center gap-2.5">
            <span
              class={cn("size-2 shrink-0 rounded-full", {
                "bg-muted-foreground/70": stage.state === "complete",
                "bg-brand-500": stage.state === "active",
                "decision-run-dot": stage.state === "active" && open,
                "border border-muted-foreground/35": stage.state === "next",
              })}
              aria-hidden="true"
            ></span>
            <span
              class={cn("text-[13px]", {
                "text-muted-foreground": stage.state === "complete",
                "font-medium text-foreground": stage.state === "active",
                "text-muted-foreground/60": stage.state === "next",
              })}
              >{stage.label}</span
            >
          </div>
          {#if index < stages.length - 1}
            <span
              class={cn("ml-[3.5px] h-3 w-px", {
                "bg-muted-foreground/45": index < activeStageIndex,
                "bg-border": index >= activeStageIndex,
              })}
              aria-hidden="true"
            ></span>
          {/if}
        {/each}
      </div>
    </Collapsible.Content>

    <p class="mt-2 text-xs leading-5 text-muted-foreground">
      {m.circles_decision_started_by()}
      <span class="font-medium text-foreground/80">{requesterName}</span>
      <time datetime={latestRunDate.toISOString()} title={latestRunDate.toLocaleString()}
        >{latestRunTimestamp.time}</time
      >.
    </p>
  </Collapsible.Root>
{:else if view.isFailed && latestRun}
  <div
    {...testIdProps("decisionFailed")}
    role={insufficient ? "status" : "alert"}
    aria-live={insufficient ? "polite" : "assertive"}
    aria-atomic="true"
    class={cn(
      "px-4 py-3",
      !embedded && "border bg-card",
      !embedded && (docked ? "rounded-t-xl rounded-b-none" : "rounded-xl"),
    )}
  >
    <div class="flex items-center gap-2.5">
      {#if insufficient}
        <CircleDashed class="size-3.5 shrink-0 text-muted-foreground" />
      {:else}
        <CircleAlert class="size-3.5 shrink-0 text-muted-foreground" />
      {/if}
      <p class="text-[13px] font-medium text-foreground">{failureTitle}</p>
      {#if view.enabled}
        <Button
          variant="secondary"
          size="sm"
          class="ml-auto h-7 shrink-0 px-2.5 text-xs"
          onclick={() => view.retry()}
        >
          {m.common_actions_try_again()}
        </Button>
      {/if}
    </div>
    <p class="ml-6 mt-1.5 text-[13px] leading-5 text-muted-foreground">
      {latestRun.failureReason ?? m.circles_decision_insufficient_reason()}
    </p>
  </div>
{/if}

<style>
  .decision-header-pulse-slot {
    display: flex;
    inline-size: 14px;
    flex: 0 0 14px;
    margin-inline-end: 6px;
    align-items: center;
    justify-content: center;
    opacity: 1;
    overflow: hidden;
    transition:
      inline-size 250ms cubic-bezier(0.4, 0, 0.2, 1),
      flex-basis 250ms cubic-bezier(0.4, 0, 0.2, 1),
      margin-inline-end 250ms cubic-bezier(0.4, 0, 0.2, 1),
      opacity 200ms cubic-bezier(0.4, 0, 0.2, 1);
  }

  .decision-header-pulse-slot-open {
    inline-size: 0;
    flex-basis: 0;
    margin-inline-end: 0;
    opacity: 0;
  }

  :global(.decision-run-content.decision-run-content[data-state]) {
    transition: opacity 200ms cubic-bezier(0.4, 0, 0.2, 1);
    animation-duration: 250ms;
    animation-timing-function: cubic-bezier(0.4, 0, 0.2, 1);
  }

  .decision-run-dot {
    animation: decision-run-pulse 2.2s ease-in-out infinite;
  }

  .decision-run-glow {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow:
      0 0 0 1px rgb(144 104 247 / 0.28),
      0 0 18px -6px rgb(119 58 237 / 0.24);
    opacity: 0.3;
    pointer-events: none;
    animation: decision-run-breathe 2.2s ease-in-out infinite;
    will-change: opacity;
  }

  @keyframes decision-run-pulse {
    0%,
    100% {
      box-shadow: 0 0 0 0 rgb(144 104 247 / 0.4);
    }

    55% {
      box-shadow: 0 0 0 5px rgb(144 104 247 / 0);
    }
  }

  @keyframes decision-run-breathe {
    0%,
    100% {
      opacity: 0.3;
    }

    50% {
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .decision-header-pulse-slot,
    :global(.decision-run-content.decision-run-content[data-state]) {
      transition: none;
      animation: none;
    }

    .decision-run-dot,
    .decision-run-glow {
      animation: none;
    }

    .decision-run-glow {
      opacity: 0.6;
    }
  }
</style>
