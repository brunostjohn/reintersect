<script lang="ts">
  import { afterNavigate, replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import { paletteState } from "$lib/components/palette/paletteState.svelte";
  import { parseCategoryParam } from "$lib/search/categories";

  const SEARCH_PARAM = "search";

  afterNavigate(({ to }) => {
    if (!to?.url.searchParams.has(SEARCH_PARAM)) return;

    paletteState.openFrom({
      entrypoint: "app_shortcut",
      category: parseCategoryParam(to.url.searchParams.get(SEARCH_PARAM)),
    });

    const replacementUrl = new URL(to.url);
    replacementUrl.searchParams.delete(SEARCH_PARAM);
    replaceState(replacementUrl, page.state);
  });
</script>
