<script lang="ts">
  import type { PaneDecisionBody } from "./paneRows";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
  import { MaybeStaticContent, READ_ONLY_RICH_TEXT_CONFIG } from "@reintersect/tiptap-svelte";
  import { cn, Skeleton, Timestamp } from "@reintersect/ui";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import { queries } from "@reintersect/zero";
  import ChatRowFlash from "$lib/components/circleChat/chat/ChatRowFlash.svelte";
  import { phaseLabel } from "$lib/components/circleChat/primitives";
  import { useZeroQuery } from "$lib/components/zero";
  import { decisionBody } from "./paneRows";

  interface Props {
    decisionId: string;
    postId: string;
    updated: boolean;
    at: number;
    current: PaneDecisionBody | null;
  }

  const { decisionId, postId, updated, at, current }: Props = $props();

  const bodyId = $props.id();

  let expanded = $state(false);

  const supplied = $derived(current?.id === decisionId ? current : null);
  const query = useZeroQuery(
    () => (supplied === null ? queries.decisions.byId({ decisionId, postId }) : undefined),
    { ttl: "5m" },
  );
  const fetched = $derived(
    !query.stale && query.current?.id === decisionId ? decisionBody(query.current) : null,
  );
  const body = $derived(supplied ?? fetched);
  const failed = $derived(body === null && query.error !== undefined);
  const missing = $derived(body === null && !query.stale && query.notFound);
  const superseded = $derived(current !== null && current.id !== decisionId);
  const expandable = $derived(body !== null && plainTextFromContent(body.document).trim() !== "");
  const label = $derived(
    updated
      ? m.circle_chat_pane_decision_updated()
      : m.circle_chat_pane_status_moved({ status: phaseLabel("decided") }),
  );
</script>

<div class="px-4 py-1.5" data-circle-pane-decision-event={decisionId}>
  <div class="flex min-w-0 items-center gap-3 text-[13px] leading-5 text-muted-foreground">
    <span class="flex w-8 shrink-0 justify-center" aria-hidden="true">
      <PhaseGlyph phase="decided" />
    </span>
    <span class="flex min-w-0 items-center gap-1.5">
      <span class="min-w-0 truncate">{label}</span>
      <span aria-hidden="true">·</span>
      <Timestamp
        size="xs"
        time={at}
        variant="timeOfDay"
        live={false}
        class="shrink-0 tabular-nums"
      />
      {#if superseded}
        <span aria-hidden="true">·</span>
        <span class="shrink-0">{m.common_labels_superseded()}</span>
      {/if}
    </span>
  </div>

  <article
    class="relative isolate ms-11 mt-1 rounded-lg border border-border/70 bg-card px-3 py-2.5 text-[13px] leading-5"
    aria-label={m.common_labels_decision()}
    data-circle-pane-decision-card=""
  >
    <ChatRowFlash class="rounded-[inherit]" />

    {#if body}
      <p
        class={cn(
          "font-medium [text-wrap:pretty]",
          superseded ? "text-foreground/70" : "text-foreground",
        )}
      >
        {body.title}
      </p>
      {#if expanded}
        <div id={bodyId} class="pane-decision-reveal mt-1 text-foreground/90">
          <MaybeStaticContent
            content={body.document}
            memoKey={`${body.id}:${body.updatedAt}`}
            type="decisions"
            config={READ_ONLY_RICH_TEXT_CONFIG}
            class="text-[13px]"
          />
        </div>
      {:else if body.statement !== ""}
        <p class="mt-0.5 line-clamp-3 text-muted-foreground [text-wrap:pretty]">{body.statement}</p>
      {/if}
      {#if expandable}
        <button
          type="button"
          class="-ms-1 mt-1 inline-flex h-6 items-center gap-1 rounded-md px-1 text-xs text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-expanded={expanded}
          aria-controls={expanded ? bodyId : undefined}
          onclick={() => (expanded = !expanded)}
          data-pane-decision-toggle=""
        >
          {expanded ? m.circle_chat_pane_decision_collapse() : m.circle_chat_pane_decision_expand()}
          <ChevronDown
            class={cn(
              "size-3 shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
              expanded && "rotate-180",
            )}
            aria-hidden="true"
          />
        </button>
      {/if}
    {:else if failed}
      <p class="text-muted-foreground" role="alert">{m.circle_chat_pane_decision_failed()}</p>
    {:else if missing}
      <p class="text-muted-foreground">{m.circles_decision_viewer_removed()}</p>
    {:else}
      <div class="flex flex-col gap-2 py-0.5" aria-hidden="true">
        <Skeleton class="h-3.5 w-3/4" />
        <Skeleton class="h-3 w-full" />
        <Skeleton class="h-3 w-2/3" />
      </div>
    {/if}
  </article>
</div>

<style>
  .pane-decision-reveal {
    animation: pane-decision-reveal 200ms cubic-bezier(0.23, 1, 0.32, 1);
  }

  @keyframes pane-decision-reveal {
    from {
      opacity: 0;
      transform: translateY(-2px);
      filter: blur(2px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .pane-decision-reveal {
      animation: pane-decision-fade 150ms ease-out;
    }

    @keyframes pane-decision-fade {
      from {
        opacity: 0;
      }
    }
  }
</style>
