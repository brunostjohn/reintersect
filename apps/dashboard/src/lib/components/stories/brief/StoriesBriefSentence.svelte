<script lang="ts">
  import type { StoryBriefSentence } from "@reintersect/effect/schema";
  import type { StoryMention } from "./storiesBrief";
  import { m } from "@reintersect/copy/messages";
  import { cn, Popover } from "@reintersect/ui";
  import { Array } from "effect";
  import { briefSentenceSegments } from "./briefSentenceSegments";
  import StoriesBriefLock from "./StoriesBriefLock.svelte";
  import StoriesBriefSources from "./StoriesBriefSources.svelte";
  import StoriesBriefStoryChip from "./StoriesBriefStoryChip.svelte";
  import { briefSentenceSources, sentenceMentions } from "./storiesBrief";

  interface Props {
    sentence: StoryBriefSentence;
    mentions: ReadonlyMap<string, StoryMention>;
  }

  const SOURCES_SURFACE_CLASS =
    "w-[296px] max-w-[calc(100vw-2rem)] rounded-xl border-card-foreground/15 bg-primary-foreground p-1.5 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75";

  const SENTENCE_CLASS =
    "cursor-pointer decoration-muted-foreground/50 decoration-dotted underline-offset-4 transition-colors hover:text-foreground hover:underline has-[[data-brief-story]:hover]:text-muted-foreground has-[[data-brief-story]:hover]:no-underline";

  const OPEN_SENTENCE_CLASS = "text-foreground underline";

  const SOURCES_BUTTON_CLASS =
    "sr-only rounded-md text-xs font-medium leading-5 text-foreground no-underline focus-visible:not-sr-only focus-visible:ml-1.5 focus-visible:inline-block focus-visible:bg-muted focus-visible:px-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  const LOCK_CLASS = "align-[-0.125em]";

  const { sentence, mentions }: Props = $props();

  let open = $state(false);
  let anchor = $state<HTMLElement | null>(null);

  const sources = $derived(briefSentenceSources(sentence));
  const segments = $derived(
    briefSentenceSegments(sentence.text, sentenceMentions(sentence, mentions)),
  );

  const toggleFromText = (event: MouseEvent) => {
    if (event.target instanceof Element && event.target.closest("a, button") !== null) return;

    open = !open;
  };
</script>

{#snippet words()}
  {#each segments as segment, index (index)}
    {#if segment.kind === "story"}
      <StoriesBriefStoryChip mention={segment.mention} />
    {:else}
      {segment.text}
    {/if}
  {/each}
{/snippet}

{#if Array.isNonEmptyReadonlyArray(sentence.gates)}
  <StoriesBriefLock gates={sentence.gates} class={LOCK_CLASS} />
{/if}

{#if Array.isNonEmptyReadonlyArray(sources)}
  <Popover.Root bind:open>
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <!-- biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: a pointer shortcut; keyboard and screen readers open the sources through the button that ends the sentence -->
    <span
      bind:this={anchor}
      class={cn(SENTENCE_CLASS, open && OPEN_SENTENCE_CLASS)}
      onclick={toggleFromText}
      data-brief-sentence=""
    >
      <!-- biome-ignore format: a line break here renders a visible space before the sources button -->
      {@render words()}<Popover.Trigger class={SOURCES_BUTTON_CLASS} data-brief-sources-trigger=""
        >{m.stories_brief_sources_hint()}</Popover.Trigger
      >
    </span>
    <Popover.Content
      customAnchor={anchor}
      align="start"
      sideOffset={6}
      class={SOURCES_SURFACE_CLASS}
    >
      {#if open}
        <StoriesBriefSources {sources} />
      {/if}
    </Popover.Content>
  </Popover.Root>
{:else}
  <span data-brief-sentence="">{@render words()}</span>
{/if}
