<script lang="ts">
  import { afterNavigate, replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import { composerState } from "$lib/components/composer";

  afterNavigate(({ to }) => {
    if (!to || to.url.searchParams.get("compose") !== "true") return;

    const replacementUrl = new URL(to.url);
    replacementUrl.searchParams.delete("compose");

    composerState.openFrom({ entrypoint: "app_shortcut" });
    replaceState(replacementUrl, page.state);
  });
</script>
