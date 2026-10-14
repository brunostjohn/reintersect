<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { ChatRow } from "$lib/components/circleChat/types";
  import type { ChatStructure } from "./chatStructure";
  import { PLACE_DELAY_MS } from "@reintersect/chat-structuring";
  import { Array } from "effect";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import ChatStoryRows from "./ChatStoryRows.svelte";
  import { chatRowKey } from "./chatGrouping";
  import { ARRIVING_KEYS, TANGLE_SCENARIO } from "./chatScenarioFixtures";

  interface Props {
    theme?: StoryTheme;
    structure?: ChatStructure;
  }

  const { theme, structure = "inline" }: Props = $props();

  let placed = $state(false);
  let round = $state(0);

  const pending = (row: ChatRow): ChatRow =>
    row.kind === "message" && ARRIVING_KEYS.includes(chatRowKey(row))
      ? { ...row, conversation: null, filing: { kind: "pending" } }
      : row;

  const rows = $derived(placed ? TANGLE_SCENARIO.rows : Array.map(TANGLE_SCENARIO.rows, pending));

  $effect(() => {
    void round;
    placed = false;

    const timer = setTimeout(() => (placed = true), PLACE_DELAY_MS);

    return () => clearTimeout(timer);
  });
</script>

<ChatStoryProvider {theme} width="main">
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-3 pb-6" data-chat-arrival="">
    <button
      type="button"
      class="mx-4 h-8 w-fit rounded-md border border-border px-3 text-[13px] font-medium transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onclick={() => (round += 1)}
    >
      Replay placement
    </button>

    <div class="flex flex-col">
      <ChatStoryRows {rows} starts={TANGLE_SCENARIO.starts} {structure} />
    </div>
  </div>
</ChatStoryProvider>
