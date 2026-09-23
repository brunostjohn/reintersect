<script lang="ts">
  import { afterNavigate, replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import { composerState } from "$lib/components/composer";
  import { paletteState } from "$lib/components/palette/paletteState.svelte";
  import { parseCategoryParam } from "$lib/search/categories";

  const SEARCH_PARAM = "search";

  afterNavigate(({ to }) => {
    if (!to) return;

    const composing = to.url.searchParams.get("compose") === "true";
    const searching = to.url.searchParams.has(SEARCH_PARAM);

    if (!(composing || searching)) return;

    const replacementUrl = new URL(to.url);

    if (composing) {
      replacementUrl.searchParams.delete("compose");
      composerState.openFrom({ entrypoint: "app_shortcut" });
    }

    if (searching) {
      replacementUrl.searchParams.delete(SEARCH_PARAM);
      paletteState.openFrom({
        entrypoint: "app_shortcut",
        category: parseCategoryParam(to.url.searchParams.get(SEARCH_PARAM)),
      });
    }

    replaceState(replacementUrl, page.state);
  });
</script>
