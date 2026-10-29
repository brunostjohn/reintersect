<script lang="ts">
  import { page } from "$app/state";
  import StoryScreen from "$lib/components/stories/page/StoryScreen.svelte";

  const storyId = $derived(page.params.id ?? "");
</script>

{#key storyId}
  <StoryScreen {storyId} />
{/key}
