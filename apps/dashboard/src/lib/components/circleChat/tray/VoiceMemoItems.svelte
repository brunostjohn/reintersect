<script lang="ts">
  import type { PersonCardAudience } from "$lib/components/persons/types";
  import type { VoiceItemView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { RECAP_META, RECAP_ROW } from "@reintersect/recap-svelte";
  import { cn } from "@reintersect/ui";
  import { formatClock } from "@reintersect/voice";
  import InlineDoItButton from "$lib/components/calls/echo/InlineDoItButton.svelte";
  import { useOneTapDoIt } from "$lib/components/calls/echo/useOneTapDoIt.svelte";
  import MachineText from "$lib/components/circleChat/primitives/MachineText.svelte";
  import ExternalPromiseItem from "$lib/components/persons/ExternalPromiseItem.svelte";
  import { itemKindLabel, itemPersonLabel } from "./voiceMemoLabels";

  interface Props {
    items: ReadonlyArray<VoiceItemView>;
    memoId: string | null;
    postId: string | null;
    teamId: string;
    audience?: PersonCardAudience;
    onseek: (ms: number) => void;
    class?: string;
  }

  const {
    items,
    memoId,
    postId,
    teamId,
    audience = null,
    onseek,
    class: className,
  }: Props = $props();

  const doIt = useOneTapDoIt({
    postId: () => postId,
    teamId: () => teamId,
    context: ({ text, window }: VoiceItemView) =>
      memoId === null || window === null
        ? null
        : { task: text, voiceMemo: { memoId, fromMs: window.fromMs, toMs: window.toMs } },
    analytics: () => ({ source: "voice_memo_item", voice_memo_id: memoId ?? undefined }),
  });
</script>

<ul class={cn("flex flex-col gap-2", className)} aria-label={m.voice_memos_items_label()}>
  {#each items as item (item.key)}
    {#if item.promise !== null}
      <li data-voice-memo-promise="">
        <ExternalPromiseItem promise={item.promise} now={Date.now()} {audience} />
      </li>
    {:else}
      {@const person = itemPersonLabel(item)}
      <li class={cn(RECAP_ROW, "flex flex-col gap-0.5 text-[13px] leading-5")}>
        <MachineText wrap>{item.text}</MachineText>
        <div class={cn(RECAP_META, "text-xs leading-6")}>
          <span>{itemKindLabel(item)}</span>
          {#if person !== null}
            <span aria-hidden="true">·</span>
            <span class="min-w-0 [overflow-wrap:anywhere]">{person}</span>
          {/if}
          {#if item.atMs !== null}
            {@const atMs = item.atMs}
            <span aria-hidden="true">·</span>
            <button
              type="button"
              class="rounded-sm tabular-nums transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              aria-label={m.voice_memos_play_from({ time: formatClock(atMs) })}
              onclick={() => onseek(atMs)}
            >
              {formatClock(atMs)}
            </button>
          {/if}
          {#if memoId !== null && postId !== null && item.window !== null}
            <span class="inline-flex">
              <InlineDoItButton blocked={doIt.blocked} onstart={() => doIt.start(item)} />
            </span>
          {/if}
        </div>
      </li>
    {/if}
  {/each}
</ul>
