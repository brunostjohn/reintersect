<script module lang="ts">
  import type { PublicStoryHeading, PublicStorySpace } from "./types";
  import { m } from "@reintersect/copy/messages";

  const SPACE = {
    first: "",
    paragraph: "mt-3",
    loose: "mt-4",
    block: "mt-6",
    section: "mt-10",
  } satisfies Record<PublicStorySpace, string>;

  const HEADINGS = {
    now: () => m.editor_stories_region_now(),
    history: () => m.editor_stories_region_history(),
  } satisfies Record<PublicStoryHeading, () => string>;
</script>

<script lang="ts">
  import type { PublicStoryLinkWire } from "./types";
  import PublicStoryAgentRun from "./PublicStoryAgentRun.svelte";
  import PublicStoryConversations from "./PublicStoryConversations.svelte";
  import PublicStoryDecisions from "./PublicStoryDecisions.svelte";
  import PublicStoryHeader from "./PublicStoryHeader.svelte";
  import PublicStoryMessageRun from "./PublicStoryMessageRun.svelte";
  import PublicStoryProse from "./PublicStoryProse.svelte";
  import { PUBLIC_STORY_LABEL_CLASS, storyEntries } from "./storyBlocks";

  interface Props {
    link: PublicStoryLinkWire;
  }

  const { link }: Props = $props();

  const entries = $derived(
    storyEntries({ blocks: link.payload.blocks, files: link.payload.resources.files }),
  );
</script>

<div class="flex min-w-0 flex-col gap-8" data-testid="public-story">
  <PublicStoryHeader {link} />

  {#if entries.length > 0}
    <div class="flex min-w-0 flex-col" data-testid="public-story-document">
      {#each entries as entry (entry.key)}
        <div
          class={["min-w-0", SPACE[entry.space]]}
          data-story-block={entry.shown._tag}
          data-region={entry.region}
        >
          {#if entry.heading !== null}
            <h2 class={[PUBLIC_STORY_LABEL_CLASS, "mb-3"]} data-testid="public-story-region">
              {HEADINGS[entry.heading]()}
            </h2>
          {/if}
          {#if entry.shown._tag === "prose"}
            <PublicStoryProse block={entry.shown.block} parts={entry.shown.parts} />
          {:else if entry.shown._tag === "messageRun"}
            <PublicStoryMessageRun run={entry.shown.block} />
          {:else if entry.shown._tag === "agentRun"}
            <PublicStoryAgentRun run={entry.shown.block} />
          {:else if entry.shown._tag === "conversations"}
            <PublicStoryConversations items={entry.shown.block.items} />
          {:else}
            <PublicStoryDecisions items={entry.shown.block.items} />
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</div>
