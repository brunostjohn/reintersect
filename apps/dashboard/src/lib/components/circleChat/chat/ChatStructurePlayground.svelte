<script module lang="ts">
  import type { ChatStructure } from "./chatStructure";

  interface StructureNote {
    readonly title: string;
    readonly note: string;
  }

  const NOTES: Record<ChatStructure, StructureNote> = {
    inline: {
      title: "Inline topic (base)",
      note: "No label lines. The topic chip follows the timestamp; select it to focus that conversation.",
    },
    labels: {
      title: "Labels",
      note: "A ruled label line where a conversation starts, a tag on every switch.",
    },
    quiet: {
      title: "Quiet",
      note: "No rule, status as a glyph, switch tags only on hover or focus.",
    },
    rail: {
      title: "Rail",
      note: "Quiet labels, plus a lane per conversation in the gutter that joins its messages.",
    },
  };
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { ChatScenarioName } from "./chatScenarioFixtures";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import ChatStoryRows from "./ChatStoryRows.svelte";
  import { CHAT_SCENARIOS } from "./chatScenarioFixtures";
  import { CHAT_STRUCTURES } from "./chatStructure";

  interface Props {
    theme?: StoryTheme;
    structures?: ReadonlyArray<ChatStructure>;
    scenario?: ChatScenarioName;
    initialFocus?: string | null;
    chipStatus?: boolean;
  }

  const {
    theme,
    structures = CHAT_STRUCTURES,
    scenario = "tangle",
    initialFocus = null,
    chipStatus = true,
  }: Props = $props();

  const story = $derived(CHAT_SCENARIOS[scenario]);
</script>

<ChatStoryProvider {theme} width="main" {initialFocus} dismissOnEscape>
  <div
    class={structures.length > 1 ? "grid gap-6 lg:grid-cols-2" : "mx-auto w-full max-w-3xl"}
    data-chat-structures=""
  >
    {#each structures as structure (structure)}
      <section
        class="flex min-w-0 flex-col rounded-lg border border-border/70 pb-4 pt-3"
        data-chat-structure={structure}
      >
        <header class="flex flex-col gap-0.5 px-4 pb-1">
          <h2 class="text-sm font-semibold leading-5">{NOTES[structure].title}</h2>
          <p class="text-xs leading-4 text-muted-foreground">{NOTES[structure].note}</p>
        </header>

        <ChatStoryRows rows={story.rows} starts={story.starts} {structure} {chipStatus} />
      </section>
    {/each}
  </div>
</ChatStoryProvider>
