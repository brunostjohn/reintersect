<script lang="ts">
  import type { PublicStoryConversationsWire } from "./types";
  import { m } from "@reintersect/copy/messages";
  import PublicPhaseChip from "./PublicPhaseChip.svelte";
  import { PUBLIC_STORY_LABEL_CLASS } from "./storyBlocks";

  interface Props {
    items: PublicStoryConversationsWire["items"];
  }

  const { items }: Props = $props();
</script>

<section class="flex min-w-0 flex-col gap-3" data-testid="public-story-conversations">
  <h2 class={PUBLIC_STORY_LABEL_CLASS}>{m.stories_document_live_conversations_title()}</h2>
  <ul class="flex min-w-0 flex-col gap-4">
    {#each items as item (item.id)}
      {@const stands = item.whereStands?.trim() ?? ""}
      <li class="flex min-w-0 flex-col gap-1" data-testid="public-story-conversation">
        <p
          class="text-pretty text-sm font-medium leading-6 text-foreground [overflow-wrap:anywhere]"
        >
          {item.title}
        </p>
        {#if stands}
          <p
            class="max-w-prose text-pretty text-sm leading-6 text-muted-foreground"
            data-machine-text=""
          >
            <span class="sr-only">{m.public_links_viewer_stands_label()}:</span>
            {stands}
          </p>
        {/if}
        {#if item.phase !== null || item.circle !== null}
          <p
            class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] leading-5 text-muted-foreground"
          >
            {#if item.phase !== null}
              <PublicPhaseChip phase={item.phase} />
            {/if}
            {#if item.circle !== null}
              {#if item.phase !== null}
                <span class="text-muted-foreground/60" aria-hidden="true">·</span>
              {/if}
              <span class="min-w-0 [overflow-wrap:anywhere]">
                {#if item.circle.emoji}
                  <span aria-hidden="true">{item.circle.emoji}</span>
                {/if}
                {item.circle.name}
              </span>
            {/if}
          </p>
        {/if}
      </li>
    {/each}
  </ul>
</section>
