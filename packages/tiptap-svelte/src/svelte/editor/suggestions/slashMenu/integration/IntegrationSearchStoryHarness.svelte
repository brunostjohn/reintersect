<script module lang="ts">
  import type {
    IntegrationSearchResult,
    IntegrationSlashAdapter,
    IntegrationSlashApp,
  } from "./types.ts";

  export type IntegrationSearchStoryMode = "results" | "loading" | "error" | "empty";

  const STORY_APP: IntegrationSlashApp = {
    appId: "app_story",
    installId: "install_story",
    slug: "acme",
    name: "Acme Deploys",
    dev: false,
    blocks: [],
    kinds: [
      { kind: "deployment", title: "Deployments", hasBlock: true },
      { kind: "service", title: "Services", hasBlock: false },
    ],
  };

  const STORY_RESULTS: ReadonlyArray<IntegrationSearchResult> = [
    {
      url: "https://deploy.acme.dev/web/4211",
      title: "web · production rollout 4211",
      subtitle: "Started by Fabia",
      status: { state: "running", label: "Rolling out" },
    },
    {
      url: "https://deploy.acme.dev/web/4208",
      title: "web · canary 4208",
      status: { state: "success", label: "Healthy" },
    },
    { url: "https://deploy.acme.dev/api/993", title: "api · hotfix 993", subtitle: "Rolled back" },
  ];

  const storyAdapter = (mode: IntegrationSearchStoryMode): IntegrationSlashAdapter => ({
    apps: [STORY_APP],
    insertBlock: () => Promise.resolve(undefined),
    resolveReference: ({ result }) =>
      Promise.resolve({
        identifier: `app_story:deployment:${result.url.split("/").at(-1)}`,
        url: result.url,
      }),
    searchQueryOptions: ({ kind, query }) => ({
      queryKey: ["storybook-integration-search", mode, kind, query],
      queryFn: () => {
        if (mode === "loading") return new Promise<never>(() => undefined);
        if (mode === "error") return Promise.reject(new Error("Fixture failure"));

        return Promise.resolve(mode === "empty" ? [] : STORY_RESULTS);
      },
      retry: false,
      gcTime: 0,
    }),
  });
</script>

<script lang="ts">
  import { ExternalReference } from "@reintersect/tiptap/isomorphic";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Editor } from "@tiptap/core";
  import { StarterKit } from "@tiptap/starter-kit";
  import { onDestroy, onMount, untrack } from "svelte";
  import IntegrationSearch from "./IntegrationSearch.svelte";

  interface Props {
    mode: IntegrationSearchStoryMode;
    typed?: string;
  }

  const { mode, typed = "web" }: Props = $props();

  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const adapter = $derived(storyAdapter(mode));
  const opening = untrack(() => typed);

  let editor = $state<Editor>();
  let search = $state<IntegrationSearch>();
  let query = $state(opening);
  let open = $state(true);

  onMount(() => {
    const instance = new Editor({
      element: document.createElement("div"),
      extensions: [StarterKit, ExternalReference().baseNodeCreate()],
      content: `<p>/acme ${opening}</p>`,
      editorProps: {
        attributes: { "aria-label": "Integration search story composer" },
        handleKeyDown: (_view, event) => open && (search?.onKeyDown({ event }) ?? false),
      },
      onUpdate: ({ editor: current }) => {
        query = current.getText().replace(/^\/acme\s?/, "");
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
    <div class="w-[24rem] max-w-full space-y-2 text-foreground">
      <div
        class="rounded-lg border bg-background p-3 text-sm"
        {@attach (element) => { element.append(currentEditor.view.dom); }}
      ></div>
      {#if open}
        {#key mode}
          <IntegrationSearch
            bind:this={search}
            editor={currentEditor}
            {adapter}
            app={STORY_APP}
            {query}
            range={{ from: 1, to: 7 + query.length }}
            dismiss={() => { open = false; }}
          />
        {/key}
      {/if}
    </div>
  {/if}
</QueryClientProvider>
