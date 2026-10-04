<script lang="ts">
  import type { ViewAuthor, ViewEventRow } from "./types";
  import { m } from "@reintersect/copy/messages";
  import DecisionMentionCard from "@reintersect/tiptap-svelte/components/DecisionMentionCard";
  import * as HoverCard from "@reintersect/ui/components/HoverCard";
  import { IsPhone } from "@reintersect/ui/isMobile";
  import { useTimestamp } from "@reintersect/ui/useTimestamp";
  import { Array, Option, pipe, Record } from "effect";
  import { useConnectHydration } from "./connectHydration.svelte";
  import ViewerAvatar from "./ViewerAvatar.svelte";
  import ViewerCallEvent from "./ViewerCallEvent.svelte";
  import { useViewerContent } from "./viewerContentStore.svelte";
  import { localViewerMoment, stableViewerDate } from "./viewerTime";

  interface Props {
    event: ViewEventRow;
    conversationTitle?: string;
    linksToPrevious: boolean;
    linksToNext: boolean;
  }

  const { event, conversationTitle, linksToPrevious, linksToNext }: Props = $props();

  const TRIGGER_CLASS =
    "relative inline-flex min-w-0 border-0 bg-transparent p-0 text-inherit no-underline transition-colors hover:text-foreground focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

  const viewer = useViewerContent();
  const hydration = useConnectHydration();
  const isPhone = new IsPhone();

  let previewOpen = $state(false);

  const phone = $derived(hydration.current && isPhone.current);
  const eventDate = $derived(new Date(event.createdAt));
  const compactTime = useTimestamp(() => ({ time: eventDate, live: false, format: "compact" }));
  const dateTime = useTimestamp(() => ({ time: eventDate, live: false, format: "date" }));
  const moment = $derived(hydration.current ? localViewerMoment(event.createdAt) : undefined);
  const timeLabel = $derived.by(() => {
    if (!hydration.current) return stableViewerDate(event.createdAt);

    const compact = compactTime.time;
    if (compact === undefined) return "";
    if (compact === "now") return m.common_time_just_now();
    if (compact.endsWith("y")) return dateTime.time ?? "";

    return m.circles_event_time_ago({ time: compact });
  });

  const decisionLabel = $derived(
    event.eventKind === "postDecisionUpdated"
      ? m.circles_event_updated_decision()
      : m.circles_event_resolved_conversation(),
  );
  const decisionId = $derived("decisionId" in event ? event.decisionId : null);
  const decision = $derived(
    pipe(
      Option.all({ id: Option.fromNullable(decisionId), store: Option.fromNullable(viewer) }),
      Option.flatMap(({ id, store }) => Record.get(store.resources.decisions, id)),
      Option.getOrUndefined,
    ),
  );

  const showDecision = () => {
    previewOpen = false;
    document.getElementById("decision")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
</script>

{#snippet actor(author: ViewAuthor | null)}
  {#if author === null}
    <span class="max-w-[40%] shrink-0 truncate">{m.circles_former_member_sentence_start()}</span>
  {:else}
    <span class="flex min-w-0 max-w-[40%] shrink-0 items-center gap-1.5">
      <ViewerAvatar {author} sizes="16px" class="size-4 shrink-0" />
      <span class="truncate text-foreground">{author.name}</span>
    </span>
  {/if}
{/snippet}

{#snippet decisionTrigger(props: Record.ReadonlyRecord<string, unknown>)}
  <button
    {...props}
    type="button"
    class={TRIGGER_CLASS}
    aria-label={m.circles_event_view_decision()}
    onclick={showDecision}
  >
    <span class="truncate">{decisionLabel}</span>
  </button>
{/snippet}

<div
  class="relative flex items-center gap-1.5 py-2 pl-[17px] pr-3 text-[13px] leading-none text-muted-foreground sm:pl-[21px] sm:pr-4"
  data-testid="connect-viewer-event"
>
  {#if linksToNext}
    <span
      class="absolute bottom-0 left-[24.5px] top-[calc(50%+10px)] w-px bg-border sm:left-[28.5px]"
      aria-hidden="true"
    ></span>
  {/if}

  {#if linksToPrevious}
    <span
      class="absolute left-[24.5px] top-0 h-[calc(50%-10px)] w-px bg-border sm:left-[28.5px]"
      aria-hidden="true"
    ></span>
  {/if}

  <div class="flex min-w-0 items-center gap-1">
    {#if event.eventKind === "callEnded"}
      <ViewerCallEvent {event} />
    {:else}
      {@render actor(event.actor)}
      {#if event.eventKind === "postMentioned"}
        <span class="shrink-0">{m.circles_event_mentioned_in()}</span>
        <a
          href={event.source.viewerPath}
          class="min-w-0 truncate text-foreground underline-offset-2 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {event.source.title}
        </a>
      {:else if event.eventKind === "callStarted" || event.eventKind === "callMoved"}
        <ViewerCallEvent {event} />
      {:else if decision === undefined}
        <span class="shrink-0">{decisionLabel}</span>
      {:else if phone}
        {@render decisionTrigger({})}
      {:else}
        <HoverCard.Root bind:open={previewOpen} openDelay={700} closeDelay={120}>
          <HoverCard.Trigger>
            {#snippet child({ props })}
              {@render decisionTrigger(props)}
            {/snippet}
          </HoverCard.Trigger>
          <HoverCard.Content
            class="w-[440px] max-w-[calc(100vw-2rem)] rounded-xl border-card-foreground/15 bg-primary-foreground p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
            align="start"
            sideOffset={6}
            role="dialog"
            aria-label={m.composer_before_post_preview_label()}
          >
            <DecisionMentionCard
              circleName={viewer?.circle?.circleName}
              circleEmoji={viewer?.circle?.circleEmoji}
              circleHref={viewer?.homeHref}
              parentTitle={conversationTitle}
              title={decision.title}
              content={decision.document}
              createdAt={Date.parse(decision.decidedAt)}
              status={decision.status}
              contributors={Array.map(decision.owners, (owner) => ({
                id: owner.id,
                name: owner.name,
                imageUrl: viewer?.resolveUrl(owner.avatarUrl) ?? undefined,
              }))}
              onopen={showDecision}
              oncurrent={showDecision}
            />
          </HoverCard.Content>
        </HoverCard.Root>
      {/if}
    {/if}
  </div>
  <span class="shrink-0 whitespace-nowrap tabular-nums" title={moment}>· {timeLabel}</span>
</div>
