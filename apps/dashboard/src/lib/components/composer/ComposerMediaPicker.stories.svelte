<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ComposerMediaPicker from "./ComposerMediaPicker.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Composer/Media picker",
    component: ComposerMediaPicker,
  });
</script>

<script lang="ts">
  import { Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import WorkspaceEmojiPickerPlayground from "$lib/components/ui/WorkspaceEmojiPickerPlayground.svelte";

  const client = new QueryClient();
</script>

{#snippet picker(state: "populated" | "loading" | "empty" | "error")}
  <QueryClientProvider {client}>
    <Tooltip.Provider>
      <WorkspaceEmojiPickerPlayground {state}>
        <div class="rounded-md border">
          <ComposerMediaPicker onPick={() => {}} onPickGif={() => false} />
        </div>
      </WorkspaceEmojiPickerPlayground>
    </Tooltip.Provider>
  </QueryClientProvider>
{/snippet}

<Story asChild name="Populated">{@render picker("populated")}</Story>
<Story asChild name="Loading">{@render picker("loading")}</Story>
<Story asChild name="Empty">{@render picker("empty")}</Story>
<Story asChild name="Error">{@render picker("error")}</Story>
