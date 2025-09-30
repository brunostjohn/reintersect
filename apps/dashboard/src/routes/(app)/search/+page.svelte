<script lang="ts">
  import { Search } from "@reintersect/ui/icons";
  import { Meilisearch } from "meilisearch";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { useTitle } from "$lib/hooks";
  import { onMount } from "svelte";

  const authContext = useAuthContext();

  const meili = $derived(
    authContext.meilisearchToken
      ? new Meilisearch({
          host: "https://edge.meilisearch.com",
          apiKey: authContext.meilisearchToken,
        })
      : undefined
  );

  let search = $state("");
  let searchBox = $state<HTMLInputElement | null>(null);

  useTitle((titleStore) => {
    titleStore.title = "Search";
  });

  onMount(() => {
    if (searchBox) {
      searchBox.focus();
    }
  });
</script>

<div class="flex h-full w-full flex-col">
  <div class="flex w-full items-center gap-4 border-b p-4">
    <Search class="text-muted-foreground size-6" />
    <input
      type="text"
      class="h-full w-full bg-transparent text-lg outline-none ring-0 ring-transparent placeholder:text-lg"
      placeholder="Search or ask a question..."
      bind:value={search}
      bind:this={searchBox}
    />
  </div>
  <div></div>
</div>
