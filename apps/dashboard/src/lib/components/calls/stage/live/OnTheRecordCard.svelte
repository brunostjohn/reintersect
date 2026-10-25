<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { OnTheRecord, RecordDestination } from "./onTheRecord.svelte";
  import Check from "@lucide/svelte/icons/check";
  import X from "@lucide/svelte/icons/x";
  import { formatCallTimestamp } from "@reintersect/calls";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import CallSpinner from "$lib/components/calls/stage/CallSpinner.svelte";
  import { emerge, LIVE_CARD, sink } from "./liveCard";
  import RecordTrimHandle from "./RecordTrimHandle.svelte";
  import { isKept } from "./recordDraft";

  interface Props {
    record: OnTheRecord;
  }

  const { record }: Props = $props();

  const callNoun = useCallNoun();

  const FADED = "text-foreground/35";

  const id = $props.id();
  const titleId = `${id}-title`;
  const hintId = `${id}-hint`;

  let words = $state<HTMLElement>();

  const draft = $derived(record.draft);
  const trim = $derived(record.trim);
  const wordAt = (index: number) =>
    draft.segments.flatMap((segment) => segment.words).find((word) => word.index === index)?.text ??
    "";
  const pending = (destination: RecordDestination) =>
    record.phase === "posting" && record.destination === destination;
  const conversationCopy = $derived(
    record.conversationCopy ?? {
      post: m.calls_stage_record_post(),
      posted: m.calls_stage_record_posted(),
    },
  );
  const postedLabel = $derived(
    record.destination === "chat" ? m.calls_stage_record_dropped() : conversationCopy.posted,
  );

  const takeFocus: Attachment<HTMLElement> = (node) => {
    const before = document.activeElement;

    node.focus({ preventScroll: true });

    return () => {
      if (before instanceof HTMLElement && node.contains(document.activeElement)) {
        before.focus({ preventScroll: true });
      }
    };
  };
</script>

{#snippet actionLabel(destination: RecordDestination, label: string)}
  {#if pending(destination)}
    <CallSpinner />
  {/if}
  {label}
{/snippet}

<div
  role="dialog"
  aria-modal="false"
  aria-labelledby={titleId}
  aria-describedby={record.phase === "idle" && !record.empty ? hintId : undefined}
  tabindex="-1"
  class={cn(LIVE_CARD, "@container")}
  data-testid="on-the-record"
  in:emerge
  out:sink
  {@attach takeFocus}
>
  <header class="flex shrink-0 items-center gap-2 pl-4 pr-2 pt-2">
    <h2 id={titleId} class="text-[11px] font-medium text-muted-foreground">
      {m.calls_stage_record_title()}
    </h2>

    {#if record.startMs !== null}
      <span class="text-[11px] tabular-nums text-muted-foreground">
        {m.calls_stage_record_clock({
          time: formatCallTimestamp(record.startMs),
          noun: callNoun(),
        })}
      </span>
    {/if}

    <Button
      variant="ghost"
      size="icon"
      class="ml-auto size-7 rounded-full text-muted-foreground hover:bg-muted/70 hover:text-primary dark:hover:bg-card-foreground/10"
      aria-label={m.common_actions_close()}
      disabled={record.phase === "posting"}
      onclick={record.close}
    >
      <X class="!size-4" />
    </Button>
  </header>

  <div class="min-h-0 overflow-y-auto overscroll-contain px-4 pb-3 pt-1">
    {#if record.empty}
      <p class="text-[13px] leading-snug text-muted-foreground">{m.calls_stage_record_empty()}</p>
    {:else}
      <div bind:this={words} class="relative flex select-none flex-col gap-3 py-1">
        {#each draft.turns as turn (turn.key)}
          <div class="flex flex-col gap-1">
            <span
              class={cn(
                "text-[12px] font-medium leading-4 text-muted-foreground transition-colors duration-150",
                !turn.words.some((word) => isKept(trim, word)) && FADED,
              )}
            >
              {turn.name}
            </span>
            <p class="text-[13px] leading-relaxed text-pretty">
              {#each turn.words as word (word.index)}
                {" "}
                <span
                  data-record-word={word.index}
                  class={cn("transition-colors duration-150", !isKept(trim, word) && FADED)}
                  >{word.text}</span
                >
              {/each}
            </p>
          </div>
        {/each}

        <RecordTrimHandle
          edge="start"
          container={words}
          index={trim.start}
          wordCount={draft.wordCount}
          word={wordAt(trim.start)}
          disabled={record.locked}
          onmove={(index) => record.trimTo("start", index)}
          onstep={(delta) => record.step("start", delta)}
        />
        <RecordTrimHandle
          edge="end"
          container={words}
          index={trim.end}
          wordCount={draft.wordCount}
          word={wordAt(trim.end)}
          disabled={record.locked}
          onmove={(index) => record.trimTo("end", index)}
          onstep={(delta) => record.step("end", delta)}
        />
      </div>
    {/if}
  </div>

  {#if !record.empty}
    <footer class="flex shrink-0 flex-col gap-2 px-4 pb-3 @md:flex-row @md:items-center @md:gap-3">
      <p
        role="status"
        class={cn(
          "flex min-h-8 min-w-0 flex-1 items-center gap-1.5 text-[12px] leading-snug text-pretty text-muted-foreground",
          record.phase === "failed" && "text-destructive",
        )}
      >
        {#if record.phase === "failed"}
          {m.calls_stage_record_failed()}
        {:else if record.phase === "posted"}
          <Check class="size-3.5 shrink-0" aria-hidden="true" />
          {postedLabel}
        {:else}
          <span id={hintId}>
            <span class="[@media(hover:none)]:hidden">{m.calls_stage_record_hint()}</span>
            <span class="hidden [@media(hover:none)]:inline"
              >{m.calls_stage_record_hint_touch()}</span
            >
          </span>
        {/if}
      </p>

      <div class="flex flex-col gap-2 @[21rem]:flex-row @[21rem]:justify-end @md:shrink-0">
        <Button
          variant="outline"
          class="h-8 w-full gap-1.5 rounded-full border-card-foreground/15 bg-transparent px-3 text-[13px] dark:hover:bg-card-foreground/10 @[21rem]:w-auto"
          disabled={record.locked}
          aria-busy={pending("chat")}
          onclick={() => void record.post("chat")}
        >
          {@render actionLabel("chat", m.calls_stage_record_drop())}
        </Button>
        <Button
          class="h-8 w-full gap-1.5 rounded-full px-3 text-[13px] @[21rem]:w-auto"
          disabled={record.locked}
          aria-busy={pending("conversation")}
          onclick={() => void record.post("conversation")}
        >
          {@render actionLabel("conversation", conversationCopy.post)}
        </Button>
      </div>
    </footer>
  {/if}
</div>
