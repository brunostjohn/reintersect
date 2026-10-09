<script module lang="ts">
  import type { ViewerPaging } from "@reintersect/connect-svelte/types";

  const TURN_ESTIMATE_PX = 400;

  const SNAPSHOT_PAGING: ViewerPaging = {
    isFetchingPreviousPage: false,
    isFetchingNextPage: false,
    isFetchPreviousPageError: false,
    isFetchNextPageError: false,
    fetchPreviousPage: () => Promise.resolve(),
    fetchNextPage: () => Promise.resolve(),
  };
</script>

<script lang="ts">
  import type { PublicLinkWire } from "$lib/publicLinks/types";
  import ViewerVirtualList from "@reintersect/connect-svelte/components/ViewerVirtualList";
  import Skeleton from "@reintersect/ui/components/Skeleton";
  import { Array, Option } from "effect";
  import { SvelteSet } from "svelte/reactivity";
  import ChatMarkdown from "./ChatMarkdown.svelte";
  import { chatBlocks } from "./chatBlocks";
  import PublicChatPrompt from "./PublicChatPrompt.svelte";
  import PublicChatSteps from "./PublicChatSteps.svelte";

  interface Props {
    link: Extract<PublicLinkWire, { kind: "agentChat" }>;
  }

  const { link }: Props = $props();

  const openSteps = new SvelteSet<string>();

  const turns = $derived(link.payload.turns);
  const promptAuthorIds = $derived(
    Array.filterMap(turns, (turn) =>
      turn._tag === "user" ? Option.some(turn.author.id) : Option.none(),
    ),
  );
  const multiParticipant = $derived(Array.dedupe(promptAuthorIds).length > 1);
  const run = $derived({ rows: turns, provenStart: true, provenEnd: true });

  const toggleSteps = (key: string, open: boolean) => {
    if (open) openSteps.add(key);
    else openSteps.delete(key);
  };
</script>

{#snippet turnSkeleton()}
  <div class="flex flex-col gap-4" aria-hidden="true">
    <Skeleton class="ms-auto h-11 w-2/3 rounded-3xl" />
    <Skeleton class="h-4 w-11/12" />
    <Skeleton class="h-4 w-2/3" />
  </div>
{/snippet}

<div class="min-w-0" data-testid="public-chat">
  <ViewerVirtualList
    {run}
    paging={SNAPSHOT_PAGING}
    keyOf={({ id }) => id}
    idOf={({ id }) => `chat-turn-${id}`}
    estimateSize={TURN_ESTIMATE_PX}
    target={null}
    skeleton={turnSkeleton}
  >
    {#snippet row(turn, _previous, next)}
      <div class={["min-w-0", next !== undefined && "pb-6"]} data-chat-turn>
        {#if turn._tag === "user"}
          <PublicChatPrompt {turn} showAuthor={multiParticipant} />
        {:else}
          <div class="flex min-w-0 flex-col gap-4" data-chat-answer>
            {#each chatBlocks(turn.parts) as block, index (index)}
              {#if block._tag === "text"}
                <ChatMarkdown content={block.markdown} />
              {:else}
                {@const key = `${turn.id}:${index}`}
                <PublicChatSteps
                  run={block}
                  open={openSteps.has(key)}
                  onToggle={(open) => toggleSteps(key, open)}
                />
              {/if}
            {/each}
          </div>
        {/if}
      </div>
    {/snippet}
  </ViewerVirtualList>
</div>
