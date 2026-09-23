<script lang="ts">
  import Search from "@lucide/svelte/icons/search";
  import { Button } from "@reintersect/ui";
  import { testIdProps } from "$lib/utils";
  import { paletteState } from "./paletteState.svelte";

  const handleOpenPalette = () => {
    paletteState.openFrom({ entrypoint: "top_bar" });
  };
</script>

<Button
  {...testIdProps("searchPaletteButtonMobile")}
  type="button"
  aria-label="Search"
  variant="ghost"
  class="size-10 rounded-full p-0 [-webkit-tap-highlight-color:transparent] hover:bg-transparent active:bg-muted"
  onclick={handleOpenPalette}
>
  <Search class="size-5" />
</Button>
