<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ViewerChatRowView } from "./types";
  import { cn } from "@reintersect/ui/utils";
  import { Array } from "effect";
  import ViewerChatEntry from "./ViewerChatEntry.svelte";
  import ViewerChatMessage from "./ViewerChatMessage.svelte";
  import { chatMessageRowId, chatTopicKeys, chatViewFacts } from "./viewerChat";
  import "./viewerPermalinkRing.css";

  interface Props {
    rows: ReadonlyArray<ViewerChatRowView>;
    topics?: boolean;
    other?: Snippet<[Extract<ViewerChatRowView, { readonly kind: "other" }>]>;
    class?: string;
  }

  const { rows, topics = true, other, class: className }: Props = $props();

  const NO_TOPICS: ReadonlySet<string> = new Set();

  const facts = $derived(Array.map(rows, chatViewFacts));
  const topicKeys = $derived(topics ? chatTopicKeys(facts) : NO_TOPICS);
  const entries = $derived(
    Array.map(Array.zip(rows, facts), ([row, own], index) => ({
      row,
      facts: own,
      previous: facts[index - 1],
    })),
  );
</script>

<div
  class={cn("flex flex-col", className)}
  data-viewer-chat-rows=""
  data-testid="connect-viewer-chat-rows"
>
  {#each entries as entry (entry.row.key)}
    <div
      id={entry.row.kind === "message" ? chatMessageRowId(entry.row.message.id) : undefined}
      class="flow-root scroll-mt-6"
    >
      <ViewerChatEntry
        facts={entry.facts}
        previous={entry.previous}
        topic={topicKeys.has(entry.row.key)}
      >
        {#snippet children(grouped)}
          {#if entry.row.kind === "message"}
            <ViewerChatMessage
              message={entry.row.message}
              {grouped}
              conversation={topicKeys.has(entry.row.key) ? entry.row.conversation : null}
            />
          {:else}
            {@render other?.(entry.row)}
          {/if}
        {/snippet}
      </ViewerChatEntry>
    </div>
  {/each}
</div>
