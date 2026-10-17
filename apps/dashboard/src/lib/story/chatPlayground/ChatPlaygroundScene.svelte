<script lang="ts">
  import type { ChatStructure } from "$lib/components/circleChat/chat/chatStructure";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { ChatRow } from "$lib/components/circleChat/types";
  import { cn } from "@reintersect/ui/utils";
  import { untrack } from "svelte";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import CircleChatViewSlot from "$lib/components/circleChat/shell/CircleChatViewSlot.svelte";
  import ChatPlaygroundPanel from "./ChatPlaygroundPanel.svelte";
  import ChatPlaygroundProviders from "./ChatPlaygroundProviders.svelte";
  import { ChatPlaygroundWorld } from "./world.svelte";

  interface Props {
    scriptId?: string;
    atMs?: number;
    mistakes?: boolean;
    gold?: boolean;
    viewer?: string;
    focus?: string | null;
    readAtMs?: number | null;
    structure?: ChatStructure;
    theme?: StoryTheme;
  }

  const {
    scriptId,
    atMs = 0,
    mistakes = true,
    gold = false,
    viewer = "theo",
    focus = null,
    readAtMs,
    structure: initialStructure = "inline",
    theme,
  }: Props = $props();

  const world = new ChatPlaygroundWorld(
    untrack(() => ({ scriptId, atMs, mistakes, gold, viewer, readAtMs })),
  );

  let structure = $state(untrack(() => initialStructure));

  const goldNote = (row: ChatRow) => {
    if (!world.gold || row.kind !== "message") return null;

    const expected = world.projection.gold.get(row.messageId);
    const predicted = world.projection.predicted.get(row.messageId) ?? "unfiled";

    return expected === undefined
      ? null
      : { expected, predicted, filing: row.filing.kind, matches: expected === predicted };
  };
</script>

{#snippet goldOverlay(row: ChatRow)}
  {@const note = goldNote(row)}
  {#if note}
    <p
      class={cn(
        "pb-0.5 pl-[60px] pr-4 font-mono text-[11px] leading-4",
        note.matches ? "text-muted-foreground/70" : "text-amber-600 dark:text-amber-400",
      )}
      data-gold-note={note.matches ? "match" : "miss"}
    >
      gold {note.expected} · fake {note.predicted} · {note.filing}
    </p>
  {/if}
{/snippet}

<PrimitiveStoryFrame {theme} width="main">
  <ChatPlaygroundProviders {world} initialFocus={focus}>
    <div
      class="h-[70vh] min-h-[520px] overflow-hidden rounded-lg border border-border/70"
      data-chat-playground=""
    >
      <CircleChatViewSlot now={world.clock.now} {structure} annotate={goldOverlay} />
    </div>

    <ChatPlaygroundPanel {world} bind:structure />
  </ChatPlaygroundProviders>
</PrimitiveStoryFrame>
