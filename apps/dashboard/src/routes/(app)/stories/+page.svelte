<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import StoriesScreen from "$lib/components/stories/StoriesScreen.svelte";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.stories_page_title();
  });
</script>

<StoriesScreen />
