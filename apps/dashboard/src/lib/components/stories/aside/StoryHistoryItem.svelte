<script module lang="ts">
  import type { StoryMomentKind } from "@reintersect/effect/schema";
  import Gavel from "@lucide/svelte/icons/gavel";
  import Handshake from "@lucide/svelte/icons/handshake";
  import Phone from "@lucide/svelte/icons/phone";
  import { PHASE_TONES } from "@reintersect/ui/phaseGlyph";

  const MOMENT_GLYPHS = {
    decision: Gavel,
    agreed: Handshake,
    call: Phone,
  } satisfies Record<StoryMomentKind, typeof Gavel>;

  const MOMENT_TONES: Readonly<Record<StoryMomentKind, string>> = {
    decision: PHASE_TONES.decided,
    agreed: PHASE_TONES.agreed,
    call: "text-foreground/70",
  };
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { StoryHistoryItemRow, StoryHistoryPhaseItem } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { MaybeStaticContent, READ_ONLY_COMPACT_CONFIG } from "@reintersect/tiptap-svelte";
  import { cn } from "@reintersect/ui";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import StoryHistoryLock from "./StoryHistoryLock.svelte";

  interface Props {
    row: StoryHistoryItemRow;
    phaseText: (item: StoryHistoryPhaseItem) => string;
  }

  const { row, phaseText }: Props = $props();

  let expanded = $state(false);
  let clamped = $state(false);

  const item = $derived(row.item);
  const gate = $derived(item.kind === "phase" ? null : item.gate);
  const textClass = $derived(
    cn(
      "min-w-0 text-[13px] leading-5 [&_[data-provenance]]:relative [&_[data-provenance]]:z-[2] [&_p]:m-0 [&_p]:!leading-5",
      !expanded && "[&_p]:line-clamp-3",
      gate !== null && "[&_p]:indent-[18px]",
      item.kind === "phase" ? "text-muted-foreground" : "text-foreground/90",
    ),
  );

  const measure: Attachment<HTMLElement> = (node) => {
    const observer = new ResizeObserver(() => {
      const paragraph = node.querySelector("p") ?? node;

      clamped = paragraph.scrollHeight - paragraph.clientHeight > 1;
    });

    observer.observe(node);

    return () => observer.disconnect();
  };
</script>

<li
  class="relative grid grid-cols-[3.5rem_1rem_minmax(0,1fr)] gap-x-2 pb-3 last:pb-0"
  data-story-history-item={item.kind}
>
  <span class="text-pretty text-[11px] font-medium leading-5 tabular-nums text-muted-foreground">
    {row.label ?? ""}
  </span>

  <span class="flex h-5 items-center justify-center">
    {#if item.kind === "moment"}
      {@const Glyph = MOMENT_GLYPHS[item.moment]}
      <Glyph
        class={cn("size-3 shrink-0", MOMENT_TONES[item.moment])}
        role="img"
        aria-label={m.stories_page_history_moment({ kind: item.moment })}
      />
    {:else if item.kind === "phase"}
      <PhaseGlyph phase={item.phase} class="size-3 shrink-0" />
    {:else}
      <span class="size-1.5 rounded-full bg-muted-foreground/50" aria-hidden="true"></span>
    {/if}
  </span>

  <div class="relative min-w-0">
    {#if gate !== null}
      <StoryHistoryLock {gate} class="absolute left-0 top-[3px] z-[2]" />
    {/if}

    <div class={textClass} {@attach measure}>
      {#if item.kind === "entry"}
        <MaybeStaticContent
          content={{ type: "doc", content: [item.paragraph] }}
          type="story"
          config={READ_ONLY_COMPACT_CONFIG}
          memoKey={`history:${JSON.stringify(item.paragraph)}`}
        />
      {:else if item.kind === "moment"}
        <p>{item.title ?? m.stories_page_history_moment({ kind: item.moment })}</p>
      {:else}
        <p>{phaseText(item)}</p>
      {/if}
    </div>

    {#if clamped && !expanded}
      <button
        type="button"
        class="absolute inset-0 z-[1] cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={m.stories_page_history_expand()}
        onclick={() => (expanded = true)}
        data-story-history-expand=""
      ></button>
    {/if}
  </div>

  {#if row.continues}
    <span
      class="absolute -bottom-0.5 left-[calc(3.5rem+1rem-0.5px)] top-[18px] w-px bg-border"
      aria-hidden="true"
    ></span>
  {/if}
</li>
