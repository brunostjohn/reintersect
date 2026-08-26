<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { DecisionRemovalTarget, DecisionRunRecord, PublishedDecisionRecord } from "./types";
  import { cn } from "@reintersect/ui";
  import { cubicInOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";
  import RemoveDecisionDialog from "$lib/components/teams/RemoveDecisionDialog.svelte";
  import UpdateDecisionDialog from "$lib/components/teams/UpdateDecisionDialog.svelte";
  import DecisionRunStatus from "./DecisionRunStatus.svelte";
  import PublishedDecision from "./PublishedDecision.svelte";

  interface Props {
    decision?: PublishedDecisionRecord | null;
    latestRun?: DecisionRunRecord | null;
    isPending: boolean;
    isFailed: boolean;
    decisionsEnabled: boolean;
    removing: boolean;
    onResolve: (resolutionNote?: JSONContent | null) => unknown;
    onRemove: (target: DecisionRemovalTarget) => boolean | undefined | Promise<boolean | undefined>;
  }

  const {
    decision = null,
    latestRun = null,
    isPending,
    isFailed,
    decisionsEnabled,
    removing,
    onResolve,
    onRemove,
  }: Props = $props();

  let updateDialogOpen = $state(false);
  let removeDialogOpen = $state(false);
  let removalTarget = $state<DecisionRemovalTarget | null>(null);

  const displayState = $derived.by(() => {
    if (decision !== null) return "published";
    if (latestRun?.status === "insufficient") return "insufficient";
    if (isFailed) return "failed";

    return "pending";
  });

  const updating = $derived(isPending && latestRun?.status !== "publishing");
  const dockedStatus = $derived(
    decision !== null &&
      latestRun !== null &&
      latestRun.status !== "publishing" &&
      (updating || isFailed),
  );
  const pending = $derived(
    decision === null && latestRun !== null && latestRun.status !== "publishing" && isPending,
  );
  const standaloneStatus = $derived(
    latestRun !== null && (pending || (decision === null && isFailed)),
  );
  const latestResolutionNote = $derived(latestRun?.resolutionNote);
  const sharedCardVisible = $derived(decision !== null || standaloneStatus);

  const transitionDecisionContent = (node: HTMLElement) => {
    const { height } = node.getBoundingClientRect();

    return {
      duration: prefersReducedMotion.current ? 0 : 280,
      easing: cubicInOut,
      css: (t: number, u: number) =>
        `height:${t * height}px;opacity:${t};overflow:hidden;filter:blur(${u * 3}px);transform:translate3d(0,${u * 6}px,0);`,
    };
  };

  const handleResolve = (resolutionNote: JSONContent | null = null) => {
    void onResolve(resolutionNote);
  };

  const handleConfirmUpdate = (resolutionNote: JSONContent | null) => {
    updateDialogOpen = false;
    handleResolve(resolutionNote);
  };

  const handleRetry = () => handleResolve(latestResolutionNote);

  const handleOpenRemove = () => {
    removalTarget = {
      expectedDecisionId: decision?.id ?? null,
      expectedDecisionRunId: latestRun?.id ?? null,
    };
    removeDialogOpen = true;
  };

  const handleConfirmRemove = async () => {
    if (removalTarget === null) return;

    const removed = await onRemove(removalTarget);
    if (removed !== false) removeDialogOpen = false;
  };

  const handleCancelPendingDecision = () => {
    if (latestRun === null) return;

    void onRemove({
      expectedDecisionId: null,
      expectedDecisionRunId: latestRun.id,
    });
  };
</script>

{#if decisionsEnabled}
  <UpdateDecisionDialog bind:open={updateDialogOpen} onConfirm={handleConfirmUpdate} />
  <RemoveDecisionDialog bind:open={removeDialogOpen} {removing} onConfirm={handleConfirmRemove} />
{/if}

{#if dockedStatus && decision}
  <PublishedDecision
    {decision}
    {latestRun}
    {isPending}
    {isFailed}
    {decisionsEnabled}
    {removing}
    onRetry={handleRetry}
    onUpdate={() => (updateDialogOpen = true)}
    onRemove={handleOpenRemove}
  />
{:else if sharedCardVisible}
  <div
    class={cn(
      "decision-state-shell relative rounded-xl border bg-card [container-type:inline-size]",
      pending ? "border-brand-500/25" : "border-border",
    )}
  >
    <span
      class={cn("decision-state-glow", pending && "decision-state-glow-active")}
      aria-hidden="true"
    ></span>
    <div class="overflow-hidden rounded-[inherit]">
      {#key displayState}
        <div transition:transitionDecisionContent>
          {#if decision}
            <PublishedDecision
              {decision}
              {latestRun}
              {isPending}
              {isFailed}
              {decisionsEnabled}
              {removing}
              onRetry={handleRetry}
              onUpdate={() => (updateDialogOpen = true)}
              onRemove={handleOpenRemove}
              embedded
            />
          {:else}
            <DecisionRunStatus
              {latestRun}
              {isPending}
              {isFailed}
              {decisionsEnabled}
              onRetry={handleRetry}
              onCancel={handleCancelPendingDecision}
              cancelling={removing}
              embedded
            />
          {/if}
        </div>
      {/key}
    </div>
  </div>
{/if}

<style>
  .decision-state-shell {
    transition: border-color 280ms cubic-bezier(0.4, 0, 0.2, 1);
  }

  .decision-state-glow {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow:
      0 0 0 1px rgb(144 104 247 / 0.28),
      0 0 18px -6px rgb(119 58 237 / 0.24);
    opacity: 0;
    pointer-events: none;
    transition: opacity 280ms cubic-bezier(0.4, 0, 0.2, 1);
  }

  .decision-state-glow-active {
    animation: decision-state-breathe 2.2s ease-in-out infinite;
  }

  @keyframes decision-state-breathe {
    0%,
    100% {
      opacity: 0.3;
    }

    50% {
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .decision-state-shell,
    .decision-state-glow {
      transition: none;
    }

    .decision-state-glow-active {
      animation: none;
      opacity: 0.6;
    }
  }
</style>
