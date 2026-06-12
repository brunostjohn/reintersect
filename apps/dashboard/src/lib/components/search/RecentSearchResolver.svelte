<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import CircleResult from "$lib/components/search/CircleResult.svelte";
  import MemberResult from "$lib/components/search/MemberResult.svelte";
  import PostResult from "$lib/components/search/PostIdResult.svelte";

  interface Props {
    item: NonNullable<QueryResultType<typeof queries.searches>>[number];
  }

  const { item }: Props = $props();
</script>

{#if item.type === "circle"}
  <CircleResult {item} />
{/if}

{#if item.type === "post"}
  <PostResult {item} />
{/if}

{#if item.type === "member"}
  <MemberResult {item} />
{/if}
