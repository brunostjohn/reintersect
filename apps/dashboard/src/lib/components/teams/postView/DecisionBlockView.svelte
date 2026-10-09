<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { DecisionPublicLink } from "./decisionBlockContext.svelte";
  import type { PostDecisionModel } from "./postDecisionState.svelte";
  import type { DecisionRemovalTarget } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn, Skeleton } from "@reintersect/ui";
  import { cubicInOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";
  import RemoveDecisionDialog from "$lib/components/teams/RemoveDecisionDialog.svelte";
  import UpdateDecisionDialog from "$lib/components/teams/UpdateDecisionDialog.svelte";
  import DecisionRunStatus from "./DecisionRunStatus.svelte";
  import { provideDecisionBlockContext } from "./decisionBlockContext.svelte";
  import PublishedDecision from "./PublishedDecision.svelte";

  interface Props {
    decisions: PostDecisionModel;
    publicLink?: DecisionPublicLink;
  }

  const { decisions, publicLink }: Props = $props();

  let updateDialogOpen = $state(false);
  let updateDialogIntent = $state<"retry" | "update">("update");
  let removeDialogOpen = $state(false);
  let removalTarget = $state<DecisionRemovalTarget | null>(null);

  const transitionDecisionContent = (node: HTMLElement) => {
    const { height } = node.getBoundingClientRect();

    return {
      duration: prefersReducedMotion.current ? 0 : 280,
      easing: cubicInOut,
      css: (t: number, u: number) =>
        `height:${t * height}px;opacity:${t};overflow:hidden;filter:blur(${u * 3}px);transform:translate3d(0,${u * 6}px,0);`,
    };
  };

  const handleConfirmUpdate = (resolutionNote?: JSONContent) =>
    decisions.resolve(
      { mode: "resolve", resolutionNote },
      updateDialogIntent === "retry" ? "retry" : "update_dialog",
    );

  const handleRemoveRequest = (target: DecisionRemovalTarget) => {
    removalTarget = target;
    removeDialogOpen = true;
  };

  const handleConfirmRemove = async () => {
    if (removalTarget === null) return;

    const removed = await decisions.remove(removalTarget);
    if (removed !== false) removeDialogOpen = false;
  };

  const view = provideDecisionBlockContext({
    decisions: () => decisions,
    onUpdate: (intent) => {
      updateDialogIntent = intent;
      updateDialogOpen = true;
    },
    onRequestRemove: handleRemoveRequest,
    publicLink: () => publicLink,
  });
</script>

{#if decisions.enabled}
  <UpdateDecisionDialog
    bind:open={updateDialogOpen}
    intent={updateDialogIntent}
    initialResolutionNote={updateDialogIntent === "retry" ? decisions.latestRun?.resolutionNote : null}
    onConfirm={handleConfirmUpdate}
  />
  <RemoveDecisionDialog
    bind:open={removeDialogOpen}
    removing={decisions.removing}
    cancelsUpdate={view.isPending}
    onConfirm={handleConfirmRemove}
  />
{/if}

{#if decisions.loading && view.decision === null}
  <div
    role="status"
    aria-label={m.circles_decision_viewer_loading()}
    class="flex min-h-48 flex-col gap-4 rounded-xl border border-border bg-card p-4"
  >
    <Skeleton class="h-3 w-20" />
    <Skeleton class="h-6 w-4/5" />
    <Skeleton class="h-16 w-full" />
    <Skeleton class="h-3 w-40" />
  </div>
{:else if view.dockedStatus}
  <PublishedDecision />
{:else if view.visible}
  <div
    class={cn(
      "decision-state-shell relative rounded-xl border bg-card [container-type:inline-size]",
      view.pendingStatus ? "border-brand-500/25" : "border-border",
    )}
  >
    <span
      class={cn("decision-state-glow", view.pendingStatus && "decision-state-glow-active")}
      aria-hidden="true"
    ></span>
    <div class="overflow-hidden rounded-[inherit]">
      {#key view.displayState}
        <div transition:transitionDecisionContent>
          {#if view.decision}
            <PublishedDecision embedded />
          {:else}
            <DecisionRunStatus embedded cancellable />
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
