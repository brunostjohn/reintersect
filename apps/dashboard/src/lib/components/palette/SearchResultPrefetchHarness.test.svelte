<script lang="ts">
  import type {
    DecisionSearchResult,
    PostSearchResult,
    ReplySearchResult,
  } from "$lib/search/types";
  import { Command } from "@reintersect/ui";
  import DecisionRow from "./DecisionRow.svelte";
  import PostRow from "./PostRow.svelte";
  import ReplyRow from "./ReplyRow.svelte";

  interface Props {
    result: PostSearchResult | ReplySearchResult | DecisionSearchResult;
  }

  const { result }: Props = $props();

  const onSelect = () => undefined;
</script>

<Command.Root>
  <Command.List>
    {#if result.kind === "post"}
      <PostRow {result} {onSelect} />
    {:else if result.kind === "reply"}
      <ReplyRow {result} {onSelect} />
    {:else}
      <DecisionRow {result} {onSelect} />
    {/if}
  </Command.List>
</Command.Root>
