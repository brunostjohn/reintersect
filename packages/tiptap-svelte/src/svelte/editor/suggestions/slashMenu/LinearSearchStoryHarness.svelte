<script lang="ts">
  import type { LinearReferenceStoryMode } from "#svelte/nodes/externalReference/storyFixtures.ts";
  import { ExternalReference } from "@reintersect/tiptap/isomorphic";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Editor } from "@tiptap/core";
  import { StarterKit } from "@tiptap/starter-kit";
  import { onDestroy, onMount } from "svelte";
  import { createLinearStoryAdapter } from "#svelte/nodes/externalReference/storyFixtures.ts";
  import LinearSearch from "./LinearSearch.svelte";

  interface Props {
    mode: LinearReferenceStoryMode;
  }

  const { mode }: Props = $props();

  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const adapter = $derived(createLinearStoryAdapter(mode));
  let editor = $state<Editor>();
  let search = $state<LinearSearch>();
  let query = $state("");
  let open = $state(true);

  onMount(() => {
    const instance = new Editor({
      element: document.createElement("div"),
      extensions: [StarterKit, ExternalReference().baseNodeCreate()],
      content: "<p>/linear </p>",
      editorProps: {
        attributes: { "aria-label": "Linear search story composer" },
        handleKeyDown: (_view, event) => open && (search?.onKeyDown({ event }) ?? false),
      },
      onUpdate: ({ editor: current }) => {
        query = current.getText().replace(/^\/linear\s?/, "");
      },
    });
    editor = instance;

    return () => instance.destroy();
  });

  onDestroy(() => client.clear());
</script>

<QueryClientProvider {client}>
  {#if editor}
    {@const currentEditor = editor}
    <div class="w-[22rem] max-w-full space-y-2 text-foreground">
      <div
        class="rounded-lg border bg-background p-3 text-sm"
        {@attach (element) => { element.append(currentEditor.view.dom); }}
      ></div>
      {#if open}
        {#key mode}
          <LinearSearch
            bind:this={search}
            editor={currentEditor}
            {adapter}
            {query}
            filter={mode === "mismatch" || mode === "accountRequired" ? "assigned" : "all"}
            range={{ from: 1, to: 9 + query.length }}
            dismiss={() => { open = false; }}
          />
        {/key}
      {/if}
    </div>
  {/if}
</QueryClientProvider>
