<script lang="ts">
  import type { ViewCall } from "./types";
  import CalendarPlus from "@lucide/svelte/icons/calendar-plus";
  import CalendarX from "@lucide/svelte/icons/calendar-x";
  import NotebookText from "@lucide/svelte/icons/notebook-text";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { connectCallAnchorId } from "@reintersect/effect/schema/permalinkUrls";
  import Button from "@reintersect/ui/components/Button";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Match } from "effect";
  import { useConnectHydration } from "./connectHydration.svelte";
  import ViewerCallFaces from "./ViewerCallFaces.svelte";
  import ViewerCallRsvp from "./ViewerCallRsvp.svelte";
  import ViewerCallSummary from "./ViewerCallSummary.svelte";
  import ViewerTimestamp from "./ViewerTimestamp.svelte";
  import { callScheduleLabel } from "./viewerCallFormat";
  import {
    callFactsLabel,
    callRsvpGroups,
    callTitle,
    joinedCallPeople,
    viewerCallCardState,
  } from "./viewerCalls";

  interface Props {
    call: ViewCall;
  }

  const { call }: Props = $props();

  const HOVER_UNLESS_CONTROL =
    "[@media(hover:hover){&:hover:not(:has([data-card-control]:hover))}]:bg-muted/40";

  const CONTROL_CLASS = "relative z-10";

  const hydration = useConnectHydration();

  const cardState = $derived(viewerCallCardState(call));
  const live = $derived(cardState === "live" || cardState === "live_empty");
  const scheduled = $derived(cardState === "scheduled");
  const ended = $derived(cardState === "ended" || cardState === "ended_summary");
  const title = $derived(callTitle(call));
  const recapHref = $derived(cardState === "ended_summary" ? call.recapPath : null);
  const joinHref = $derived(scheduled || live ? call.joinUrl : null);
  const nowMs = $derived(hydration.current ? Date.now() : null);
  const meta = $derived.by(() => {
    if (ended) return callFactsLabel(call);
    if (cardState === "cancelled") return m.connect_viewer_call_cancelled();
    if (call.scheduledFor === null) return "";

    return callScheduleLabel({
      scheduledFor: call.scheduledFor,
      durationMinutes: call.durationMinutes,
      nowMs,
    });
  });
  const metaWraps = $derived(scheduled || cardState === "ended_summary");
  const note = $derived(
    Match.value(cardState).pipe(
      Match.when("live_empty", () => m.calls_recap_card_nobody_in_call()),
      Match.when("detached", () => m.connect_viewer_call_detached()),
      Match.orElse(() => null),
    ),
  );
  const Icon = $derived(
    Match.value(call.status).pipe(
      Match.when("cancelled", () => CalendarX),
      Match.when("scheduled", () => CalendarPlus),
      Match.orElse(() => Phone),
    ),
  );
  const presentPeople = $derived(
    cardState === "live" ? Array.filter(call.people, ({ present }) => present) : [],
  );
  const rsvpGroups = $derived(scheduled ? callRsvpGroups(call) : []);
</script>

<article
  id={connectCallAnchorId(call.id)}
  class={cn(
    "@container relative scroll-mt-6 rounded-lg border border-border bg-card px-2.5 py-2 transition-colors",
    recapHref && HOVER_UNLESS_CONTROL,
  )}
  aria-label={scheduled ? m.calls_recap_card_scheduled_label() : m.calls_recap_card_label()}
  data-call-state={cardState}
  data-testid="connect-viewer-call"
>
  <div class="flex min-w-0 items-center gap-2">
    <div class="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted/50">
      <Icon class="size-3.5 text-muted-foreground" aria-hidden="true" />
    </div>

    <div class="flex min-w-0 flex-1 flex-col">
      <p
        class={cn(
          "flex min-w-0 items-center gap-x-1.5 text-[13px] leading-5",
          metaWraps && "flex-wrap @sm:flex-nowrap",
        )}
      >
        {#if recapHref}
          <a
            href={recapHref}
            class="min-w-0 truncate font-medium after:absolute after:inset-0 after:rounded-[7px] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
          >
            {title}
          </a>
        {:else}
          <span
            class={cn(
              "min-w-0 truncate font-medium",
              cardState === "cancelled" && "text-muted-foreground",
            )}
          >
            {title}
          </span>
        {/if}

        {#if live}
          <span
            class="flex min-w-0 shrink-0 items-center gap-1.5 text-muted-foreground"
            role="status"
          >
            <span
              class="size-1.5 shrink-0 rounded-full bg-brand-600 dark:bg-brand-300"
              aria-hidden="true"
            ></span>
            {m.calls_recap_card_live()}
          </span>
        {:else if meta}
          <span
            class={cn("shrink-0 text-muted-foreground", metaWraps && "hidden @sm:inline")}
            aria-hidden="true"
          >
            ·
          </span>
          <span
            class={cn(
              "min-w-0 shrink-[3] truncate text-muted-foreground tabular-nums @md:shrink-0",
              metaWraps && "basis-full @sm:basis-auto",
            )}
          >
            {meta}
          </span>
        {/if}
      </p>

      {#if note}
        <p class="truncate text-xs leading-4 text-muted-foreground">{note}</p>
      {/if}
    </div>

    {#if cardState === "live"}
      <div class="hidden shrink-0 items-center gap-2 @sm:flex">
        <ViewerCallFaces people={presentPeople} />
        <span class="truncate text-[13px] leading-5 text-muted-foreground">
          {m.calls_recap_card_present_count({ count: call.presentCount })}
        </span>
      </div>
    {/if}

    {#if ended && call.endedAt}
      <ViewerTimestamp
        time={call.endedAt}
        size="xs"
        class="shrink-0 whitespace-nowrap tabular-nums"
      />
    {/if}

    {#if joinHref}
      <Button
        href={joinHref}
        variant="outline"
        size="sm"
        class="{CONTROL_CLASS} h-7 shrink-0 px-3"
        data-card-control
        data-testid="connect-viewer-call-join"
      >
        {m.calls_recap_join()}
      </Button>
    {/if}
  </div>

  {#if cardState === "ended_summary" && call.summary}
    <div class="pt-2.5">
      <ViewerCallSummary summary={call.summary} />
    </div>

    <div class="mt-2 flex min-w-0 items-center gap-3 border-t border-border/70 pt-2">
      <ViewerCallFaces people={joinedCallPeople(call)} />
      {#if call.recapPath}
        <Button
          href={call.recapPath}
          variant="ghost"
          size="sm"
          class="{CONTROL_CLASS} ml-auto h-7 shrink-0 gap-1.5 px-2 text-[13px] text-muted-foreground hover:text-foreground"
          data-card-control
        >
          <NotebookText class="size-3.5" aria-hidden="true" />
          {m.connect_viewer_call_read_summary()}
        </Button>
      {/if}
    </div>
  {:else if rsvpGroups.length > 0}
    <div
      class="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-t border-border/70 pt-2"
    >
      <ViewerCallRsvp groups={rsvpGroups} />
    </div>
  {/if}
</article>
