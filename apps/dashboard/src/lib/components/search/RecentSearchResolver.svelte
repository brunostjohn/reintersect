<script lang="ts">
  import type { Search } from "@reintersect/backend/zeroSchema";
  import CircleResult from "./CircleResult.svelte";
  import MemberResult from "./MemberResult.svelte";
  import PostResult from "./PostIdResult.svelte";

  interface Props {
    item: Search[number];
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
