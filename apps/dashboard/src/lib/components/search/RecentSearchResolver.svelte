<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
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
