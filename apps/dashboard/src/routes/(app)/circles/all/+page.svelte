<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { page } from "$app/state";
  import CirclesAllView from "$lib/components/circlesAll/CirclesAllView.svelte";
  import { externalFilterFrom } from "$lib/components/circlesAll/circlesAllUrl";
  import { useTitle } from "$lib/hooks";

  const external = $derived(externalFilterFrom(page.url.searchParams));

  useTitle((titleStore) => {
    titleStore.title = external ? m.circles_all_external_page_title() : m.circles_all_page_title();
  });
</script>

<CirclesAllView />
