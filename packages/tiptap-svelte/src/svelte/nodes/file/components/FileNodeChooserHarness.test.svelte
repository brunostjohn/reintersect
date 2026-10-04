<script lang="ts">
  import type { MediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { onDestroy } from "svelte";
  import { setMediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import FileNodeChooser from "./FileNodeChooser.svelte";

  interface Props {
    media?: MediaAdapter;
    interactive: boolean;
    id?: string;
    file?: string;
  }

  const { media, interactive, id, file }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  setQueryClientContext(queryClient);
  queryClient.mount();
  // svelte-ignore state_referenced_locally
  if (media) setMediaAdapter(media);
  setRichContentInteractive(() => interactive);

  onDestroy(() => queryClient.unmount());
</script>

<FileNodeChooser {id} {file} title="report.pdf" type="application/pdf" size={2048} />
