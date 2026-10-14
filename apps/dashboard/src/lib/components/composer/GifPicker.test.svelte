<script lang="ts">
  import type { KlipyGif } from "$lib/gifs/types";
  import { Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import WorkspaceEmojiPickerPlayground from "$lib/components/ui/WorkspaceEmojiPickerPlayground.svelte";
  import ComposerMediaPicker from "./ComposerMediaPicker.svelte";
  import GifPicker from "./GifPicker.svelte";

  interface Props {
    onPick: (gif: KlipyGif) => boolean;
    mediaPicker?: boolean;
    gifs?: boolean;
  }
  const { onPick, mediaPicker = false, gifs = true }: Props = $props();

  const client = new QueryClient();
</script>

<QueryClientProvider {client}>
  <Tooltip.Provider>
    {#if mediaPicker}
      <WorkspaceEmojiPickerPlayground>
        <ComposerMediaPicker onPick={() => {}} onPickGif={gifs ? onPick : undefined} />
      </WorkspaceEmojiPickerPlayground>
    {:else}
      <GifPicker {onPick} />
    {/if}
  </Tooltip.Provider>
</QueryClientProvider>
