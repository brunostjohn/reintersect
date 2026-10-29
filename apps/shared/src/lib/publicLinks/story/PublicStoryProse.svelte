<script lang="ts">
  import type { PublicStoryProsePart, PublicStoryProseWire } from "./types";
  import { m } from "@reintersect/copy/messages";
  import MaybeStaticContent from "@reintersect/tiptap-svelte/components/MaybeStaticContent";
  import { READ_ONLY_RICH_TEXT_CONFIG } from "@reintersect/tiptap-svelte/readOnlyConfigs";
  import PublicStoryQuote from "./PublicStoryQuote.svelte";

  interface Props {
    block: PublicStoryProseWire;
    parts: ReadonlyArray<PublicStoryProsePart>;
  }

  const { block, parts }: Props = $props();
</script>

<div
  class={[
    "flex min-w-0 flex-col gap-4 [&_.tiptap>:first-child]:mt-0 [&_.tiptap>:last-child]:mb-0",
    block.machine && "text-muted-foreground",
  ]}
  data-testid="public-story-prose"
  data-machine-text={block.machine ? "" : undefined}
>
  {#if block.machine}
    <span class="sr-only">{m.circle_chat_machine_written()}:</span>
  {/if}
  {#each parts as part (part.key)}
    {#if part._tag === "quote"}
      <PublicStoryQuote attrs={part.attrs} content={part.content} memoKey={part.key} />
    {:else}
      <MaybeStaticContent
        content={part.content}
        type="story"
        config={READ_ONLY_RICH_TEXT_CONFIG}
        memoKey={`public-story:${part.key}`}
        class="min-w-0 text-base"
      />
    {/if}
  {/each}
</div>
