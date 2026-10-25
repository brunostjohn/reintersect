<script lang="ts">
  import type Phone from "@lucide/svelte/icons/phone";
  import type { Snippet } from "svelte";
  import type { CallCardState } from "$lib/components/calls/callCardState";
  import type { CallRecord } from "$lib/components/calls/callRecord";
  import type { CallPerson } from "./types";
  import Link from "@lucide/svelte/icons/link";
  import { formatCallTimestamp } from "@reintersect/calls";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Shimmer, Timestamp, useInterval } from "@reintersect/ui";
  import { Duration } from "effect";
  import {
    formatDurationMinutes,
    formatScheduledFor,
    formatStartsIn,
  } from "$lib/components/calls/callFormat";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import { testIdProps } from "$lib/utils";
  import CallCardPresence from "./CallCardPresence.svelte";
  import { liveTopic } from "./liveTopic";

  const LIVE_TICK = Duration.seconds(1);

  const CONTROL_CLASS = "relative z-10";

  type CallRowSource = Pick<
    CallRecord,
    | "title"
    | "startedAt"
    | "scheduledFor"
    | "durationMinutes"
    | "presentCount"
    | "processingStatus"
    | "endedAt"
  > &
    Partial<Pick<CallRecord, "note" | "liveHeadline" | "liveHeadlineAt">>;

  interface Props {
    call: CallRowSource;
    cardState: Exclude<CallCardState, "hidden">;
    nowMs: number;
    facts: string;
    present: readonly CallPerson[];
    recapDeleted?: string;
    notice?: string;
    icon: typeof Phone;
    joinPending: boolean;
    href?: string;
    linkTestId?: string;
    onOpen?: () => void;
    onJoin?: () => void;
    onCopyLink?: () => void;
    onRetry?: () => void;
    qualifier?: Snippet;
    menu?: Snippet;
  }

  const {
    call,
    cardState,
    nowMs,
    facts,
    present,
    recapDeleted,
    notice,
    icon: Icon,
    joinPending,
    href,
    linkTestId,
    onOpen,
    onJoin,
    onCopyLink,
    onRetry,
    qualifier,
    menu,
  }: Props = $props();

  const callNoun = useCallNoun();

  let liveNowMs = $state(Date.now());

  useInterval(() => ({
    time: LIVE_TICK,
    autoStart: true,
    execute: () => {
      if (cardState === "live") liveNowMs = Date.now();
    },
  }));

  const upcoming = $derived(cardState === "scheduled" || cardState === "scheduled_joinable");
  const live = $derived(cardState === "live" || cardState === "live_empty");
  const ended = $derived(!(upcoming || live));
  const joinable = $derived(live || cardState === "scheduled_joinable");
  const liveMs = $derived(Math.max(liveNowMs, nowMs));
  const elapsed = $derived(
    call.startedAt === null ? "" : formatCallTimestamp(liveMs - call.startedAt),
  );
  const topic = $derived(
    cardState === "live"
      ? liveTopic({
          headline: call.liveHeadline ?? null,
          headlineAt: call.liveHeadlineAt ?? null,
          nowMs: liveMs,
        })
      : null,
  );
  const people = $derived(cardState === "live" ? present : []);
  const presenceLabel = $derived(
    cardState === "live"
      ? m.calls_recap_card_present_count({ count: call.presentCount })
      : undefined,
  );
  const meta = $derived.by(() => {
    if (ended) return facts;
    if (call.scheduledFor === null) return "";
    if (cardState === "scheduled_joinable") return formatStartsIn(call.scheduledFor, nowMs);

    return `${formatScheduledFor({ scheduledFor: call.scheduledFor, nowMs })} · ${formatDurationMinutes(call.durationMinutes ?? 30)}`;
  });
  const metaWraps = $derived(upcoming || cardState === "ended_summary");
  const workingLine = $derived(
    call.processingStatus === "summarizing"
      ? m.calls_recap_writing_summary()
      : m.calls_recap_card_transcribing(),
  );

  const open = (event: MouseEvent) => {
    if (onOpen === undefined || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    event.preventDefault();
    onOpen();
  };
</script>

<div class="flex min-w-0 items-center gap-2">
  <div class="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted/50">
    <Icon class="size-3.5 text-muted-foreground" />
  </div>

  <div class="flex min-w-0 flex-1 flex-col">
    <p
      class={cn(
        "flex min-w-0 items-center gap-x-1.5 text-[13px] leading-5",
        metaWraps && "flex-wrap @sm:flex-nowrap",
      )}
    >
      {#if href}
        <a
          {href}
          class="min-w-0 truncate font-medium after:absolute after:inset-0 after:rounded-[7px] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
          onclick={open}
          {...linkTestId ? testIdProps(linkTestId) : {}}
        >
          {call.title ?? m.calls_recap_call_title_fallback({ noun: callNoun() })}
        </a>
      {:else}
        <span class="min-w-0 truncate font-medium">
          {call.title ?? m.calls_recap_call_title_fallback({ noun: callNoun() })}
        </span>
      {/if}

      {@render qualifier?.()}

      {#if live}
        <span
          class="flex min-w-0 shrink-0 items-center gap-1.5 text-muted-foreground"
          role="status"
        >
          <span
            class="size-1.5 shrink-0 rounded-full bg-brand-600 dark:bg-brand-300"
            aria-hidden="true"
          ></span>
          {#if cardState === "live"}
            <span>{m.calls_recap_card_live()} · <span class="tabular-nums">{elapsed}</span></span>
          {:else}
            {m.calls_recap_card_live()}
          {/if}
        </span>

        {#if cardState === "live"}
          <span
            class="min-w-0 shrink-[3] truncate text-muted-foreground empty:hidden"
            aria-live="polite"
          >
            {#if topic}
              · {topic}
            {/if}
          </span>
        {/if}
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

    {#if notice}
      <p class="truncate text-xs leading-4 text-muted-foreground">{notice}</p>
    {:else if upcoming && call.note}
      <p class="hidden truncate text-xs leading-4 text-muted-foreground @sm:block">{call.note}</p>
    {:else if cardState === "live_empty"}
      <p class="truncate text-xs leading-4 text-muted-foreground">
        {m.calls_recap_card_nobody_in_call()}
      </p>
    {:else if cardState === "ended_working"}
      <Shimmer as="p" phase="global" class="truncate text-xs leading-4 text-muted-foreground">
        {workingLine}
      </Shimmer>
    {:else if cardState === "ended_no_transcript"}
      <p class="truncate text-xs leading-4 text-muted-foreground">
        {m.calls_recap_card_no_transcript()}
      </p>
    {:else if cardState === "ended_failed"}
      <p class="truncate text-xs leading-4 text-muted-foreground">
        {m.calls_recap_card_summary_failed()}
      </p>
    {:else if recapDeleted}
      <p class="truncate text-xs leading-4 text-muted-foreground">{recapDeleted}</p>
    {/if}
  </div>

  {#if people.length > 0 || presenceLabel}
    <div class="hidden shrink-0 @sm:flex">
      <CallCardPresence {people} label={presenceLabel} />
    </div>
  {/if}

  {#if ended && call.endedAt}
    <Timestamp time={call.endedAt} size="xs" class="shrink-0 whitespace-nowrap tabular-nums" />
  {/if}

  <div class="flex shrink-0 items-center gap-1">
    {#if joinable && onJoin}
      <Button
        variant="outline"
        size="sm"
        class="{CONTROL_CLASS} h-7 px-3"
        data-card-control
        disabled={joinPending}
        onclick={onJoin}
      >
        {m.calls_recap_join()}
      </Button>
    {:else if cardState === "scheduled" && onCopyLink}
      <Button
        variant="ghost"
        size="sm"
        class="{CONTROL_CLASS} h-7 gap-1.5 px-2 text-[13px] text-muted-foreground hover:text-foreground"
        data-card-control
        aria-label={m.common_actions_copy_link()}
        onclick={onCopyLink}
      >
        <Link class="size-3.5" />
        <span class="hidden @sm:inline">{m.common_actions_copy_link()}</span>
      </Button>
    {:else if cardState === "ended_failed" && onRetry}
      <Button
        variant="ghost"
        size="sm"
        class="{CONTROL_CLASS} h-7 px-2 text-[13px]"
        data-card-control
        onclick={onRetry}
      >
        {m.common_actions_try_again()}
      </Button>
    {/if}

    {@render menu?.()}
  </div>
</div>
