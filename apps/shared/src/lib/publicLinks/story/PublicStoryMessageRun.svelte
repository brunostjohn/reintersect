<script lang="ts">
  import type { PublicStoryRunWire } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Array, Option } from "effect";
  import { Mounted } from "$lib/mounted.svelte";
  import PublicChatRow from "$lib/publicLinks/conversation/PublicChatRow.svelte";
  import PublicStoryMemo from "./PublicStoryMemo.svelte";
  import { storyRunRows } from "./storyMessages";

  interface Props {
    run: PublicStoryRunWire;
  }

  const { run }: Props = $props();

  const mounted = new Mounted();

  const rows = $derived(storyRunRows(run.messages));
  const place = $derived(run.circle?.name.trim() ?? "");
  const label = $derived(
    place === ""
      ? m.public_links_viewer_messages_label()
      : m.stories_document_message_run_label({ place }),
  );
</script>

<section class="flex min-w-0 flex-col" aria-label={label} data-testid="public-story-run">
  {#if run.circle !== null && place !== ""}
    <p
      class="flex h-5 min-w-0 items-center gap-1.5 text-[13px] font-medium leading-5 text-muted-foreground"
      aria-hidden="true"
    >
      {#if run.circle.emoji}
        <span class="shrink-0">{run.circle.emoji}</span>
      {/if}
      <span class="min-w-0 truncate">{place}</span>
    </p>
  {/if}
  <div class="-mx-2 min-w-0">
    {#each rows as row, index (row.key)}
      {@const memos = run.messages[index]?.memos ?? []}
      <PublicChatRow
        {row}
        previous={Option.getOrNull(Array.get(rows, index - 1))}
        event={undefined}
        local={mounted.current}
      />
      {#each memos as memo, memoIndex (memoIndex)}
        <PublicStoryMemo {memo} class="pt-1 pb-1.5 pl-[3.25rem] pr-2" />
      {/each}
    {/each}
  </div>
</section>
