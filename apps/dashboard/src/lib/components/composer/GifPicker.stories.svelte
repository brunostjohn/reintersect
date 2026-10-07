<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import GifPicker from "./GifPicker.svelte";

  const { Story } = defineMeta({ title: "Dashboard/Composer/GIF search", component: GifPicker });
</script>

<script lang="ts">
  import { Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";

  const client = new QueryClient();
</script>

<Story asChild name="Live search">
  <QueryClientProvider {client}>
    <Tooltip.Provider
      ><div class="w-[21.5rem] rounded-md border">
        <GifPicker onPick={() => false} />
      </div></Tooltip.Provider
    >
  </QueryClientProvider>
</Story>
