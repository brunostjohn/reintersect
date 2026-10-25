<script lang="ts">
  import type { StoryAuthor } from "$lib/story/types";
  import { PEOPLE } from "$lib/story/fixtures";
  import Avatar from "./Avatar.svelte";
  import ReintersectAvatar from "./ReintersectAvatar.svelte";

  interface Props {
    author: StoryAuthor;
    size: number;
    class?: string;
  }

  const { author, size, class: className }: Props = $props();
</script>

{#if author.kind === "person"}
  <Avatar person={PEOPLE[author.person]} {size} class={className} />
{:else}
  <ReintersectAvatar {size} class={className} />
{/if}
