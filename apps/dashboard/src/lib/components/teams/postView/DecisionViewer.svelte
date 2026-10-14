<script lang="ts">
  import History from "@lucide/svelte/icons/history";
  import { m } from "@reintersect/copy/messages";
  import { provideDecisionContext } from "@reintersect/tiptap-svelte";
  import { cn, ResponsiveDialog, ScrollArea, Skeleton, useIsPhone } from "@reintersect/ui";
  import { tick } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import { analytics } from "$lib/analytics";
  import { useZero } from "$lib/components/zero";
  import DecisionContent from "./DecisionContent.svelte";
  import { asPublishedDecisionRecord } from "./types";
  import { useDecisionRevision } from "./useDecisionRevision.svelte";

  interface Props {
    decisionId: string | null;
    postId: string;
    teamId: string;
    open: boolean;
    onselect: (decisionId: string) => void;
  }

  let { decisionId, postId, teamId, open = $bindable(), onselect }: Props = $props();

  const z = useZero();
  const isPhone = useIsPhone();
  const revision = useDecisionRevision(() => ({ decisionId, postId, active: open }));
  const revisionState = $derived(revision.state);
  const decision = $derived(revisionState.kind === "ready" ? revisionState.decision : undefined);
  const record = $derived(asPublishedDecisionRecord(decision));
  const showSuperseded = $derived(
    revisionState.kind === "ready" && revisionState.status === "superseded",
  );
  const supersededLabel = $derived(
    revisionState.kind === "ready" && revisionState.supersededAt !== null
      ? new Date(revisionState.supersededAt).toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
        })
      : "",
  );
  const viewedDecisions = new SvelteSet<string>();
  let contentElement = $state<HTMLElement | null>(null);

  provideDecisionContext(() => ({
    post: {
      title: decision?.post?.title ?? null,
      aiGeneratedTitle: decision?.post?.aiGeneratedTitle ?? null,
    },
    decision: decision ? { updatedAt: decision.updatedAt } : null,
  }));

  $effect(() => {
    if (!(open && decision) || viewedDecisions.has(decision.id)) return;

    viewedDecisions.add(decision.id);
    analytics.capture("decision_viewed", {
      decision_id: decision.id,
      post_id: decision.postId,
      target_circle_id: teamId,
      is_resolver: decision.resolvedById === z.context?.memberId,
      is_participant: decision.participants.some(
        (participant) => participant.memberId === z.context?.memberId,
      ),
      decision_surface: "timeline",
    });
  });

  const openCurrent = async () => {
    const currentDecisionId = decision?.post?.currentDecisionId;
    if (!currentDecisionId) return;

    onselect(currentDecisionId);
    await tick();
    contentElement?.focus({ preventScroll: true });
  };
</script>

<ResponsiveDialog.Root bind:open>
  <ResponsiveDialog.Content
    class="flex max-h-[min(90dvh,52rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
    drawerClass="max-h-[92dvh]"
  >
    <ResponsiveDialog.Title class="sr-only">{m.common_labels_decision()}</ResponsiveDialog.Title>
    <ResponsiveDialog.Description class="sr-only">
      {m.circles_decision_viewer_description()}
    </ResponsiveDialog.Description>
    {#if revisionState.kind === "ready" && revisionState.status === "superseded"}
      <div class={cn("shrink-0", isPhone.current && "mt-3.5")}>
        {#if revisionState.currentDecisionId}
          <button
            type="button"
            class={cn("flex min-h-11 w-full items-center gap-2.5 border-y border-border bg-muted/40 px-[22px] py-[11px] text-left text-[13px] text-foreground/80 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring dark:text-[hsl(240_5%_78%)]", !isPhone.current && "pr-12")}
            aria-label={m.circles_decision_viewer_view_current_label()}
            onclick={openCurrent}
          >
            <History class="size-3.5 shrink-0 text-muted-foreground" />
            <span class="min-w-0 flex-1"
              >{m.common_labels_superseded()}
              {#if supersededLabel}
                {supersededLabel}
              {/if}
              {m.circles_decision_viewer_by_newer()}</span
            >
            <span class="shrink-0 font-medium text-brand-600 dark:text-brand-400"
              >{m.circles_decision_viewer_view_current()}</span
            >
          </button>
        {:else}
          <p
            class="flex items-center gap-2.5 border-y border-border bg-muted/40 px-[22px] py-[11px] text-[13px] text-muted-foreground"
          >
            <History class="size-3.5 shrink-0" />
            {m.common_labels_superseded()}
            {#if supersededLabel}
              {supersededLabel}
            {/if}
            {m.circles_decision_viewer_no_active()}
          </p>
        {/if}
      </div>
    {/if}
    <section
      bind:this={contentElement}
      tabindex="-1"
      aria-label={m.circles_decision_viewer_content_label()}
      class="min-h-0 outline-none"
    >
      {#key decisionId}
        <ScrollArea.Root
          type="auto"
          class={cn(
            "my-3 min-h-0 w-full",
            isPhone.current
              ? "max-h-[calc(92dvh-3rem)]"
              : "max-h-[calc(min(90dvh,52rem)-1.5rem)]",
            showSuperseded && isPhone.current && "mt-0 max-h-[calc(92dvh-7rem)]",
            showSuperseded && !isPhone.current && "mt-0 max-h-[calc(min(90dvh,52rem)-7rem)]",
          )}
          scrollbarYClasses="mr-1 w-1.5 border-0 p-0"
        >
          <div
            class={cn("[container-type:inline-size]", showSuperseded ? "pt-5" : "pt-2", isPhone.current ? "px-[22px]" : "px-6")}
          >
            {@render decisionDocument()}
          </div>
        </ScrollArea.Root>
      {/key}
    </section>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>

{#snippet decisionDocument()}
  {#if revisionState.kind === "error"}
    <div class="space-y-2 pb-6 pt-3" role="alert">
      <h2 class="text-base font-semibold text-foreground">
        {m.circles_decision_viewer_load_failed()}
      </h2>
      <p class="max-w-prose text-sm leading-relaxed text-muted-foreground">
        {m.circles_decision_viewer_load_failed_description()}
      </p>
    </div>
  {:else if revisionState.kind === "ready" && record}
    {#if revisionState.status === "removed"}
      <div class="mb-5 space-y-1 text-sm">
        <p class="font-medium text-foreground">{m.circles_decision_viewer_removed()}</p>
        <p class="text-muted-foreground">{m.circles_decision_viewer_removed_description()}</p>
      </div>
    {/if}
    <DecisionContent decision={record} superseded={showSuperseded} />
  {:else if revisionState.kind === "unavailable"}
    <div class="space-y-2 pb-6 pt-3">
      <h2 class="text-base font-semibold text-foreground">
        {m.circles_decision_viewer_unavailable()}
      </h2>
      <p class="max-w-prose text-sm leading-relaxed text-muted-foreground">
        {m.circles_decision_viewer_unavailable_description()}
      </p>
    </div>
  {:else}
    <div class="flex flex-col gap-4" role="status" aria-label={m.circles_decision_viewer_loading()}>
      <Skeleton class="h-3 w-20" />
      <Skeleton class="h-8 w-4/5" />
      <Skeleton class="h-28 w-full" />
      <Skeleton class="h-3 w-40" />
    </div>
  {/if}
{/snippet}

<style>
  @media (prefers-reduced-motion: reduce) {
    button {
      transition: none;
    }
  }
</style>
