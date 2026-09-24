<script lang="ts">
  import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
  import { ExternalReference } from "@reintersect/tiptap/isomorphic";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { Editor } from "@tiptap/core";
  import { StarterKit } from "@tiptap/starter-kit";
  import { onMount, setContext, untrack } from "svelte";
  import {
    connectorRecordOf,
    referenceZeroContext,
  } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
  import { GRANOLA_STORY_NOTE } from "#svelte/nodes/externalReference/referenceStoryFixtures.ts";
  import GranolaSearch from "./GranolaSearch.svelte";

  interface Props {
    mode: "results" | "empty" | "noNotes";
  }

  const { mode }: Props = $props();

  const roadmap = {
    ...GRANOLA_STORY_NOTE,
    identifier: "8c11a7d2-64bf-4e0a-8d33-1f7c9b5e2a61",
    url: "https://notes.granola.ai/d/8c11a7d2-64bf-4e0a-8d33-1f7c9b5e2a61",
    title: "Roadmap review",
    folderNames: ["Product", "Leadership", "Design", "Research"],
  };
  const rows = untrack(() =>
    mode === "results" ? [connectorRecordOf(GRANOLA_STORY_NOTE), connectorRecordOf(roadmap)] : [],
  );
  const adapter: ExternalReferenceAdapter = {
    resolve: () => Promise.resolve(GRANOLA_STORY_NOTE),
    settingsHref: () => (mode === "noNotes" ? "#workspace-integrations" : undefined),
    accountSettingsHref: () => undefined,
    scopeKey: () => `granola-story-${mode}`,
  };
  const initialQuery = untrack(() => (mode === "empty" ? "quarterly" : ""));

  setContext(
    ZERO_CONTEXT_KEY,
    referenceZeroContext(() => ({ orgId: "story-workspace", rows })),
  );

  let editor = $state<Editor>();
  let query = $state(untrack(() => initialQuery));
  let open = $state(true);
  let search = $state<GranolaSearch>();

  onMount(() => {
    const instance = new Editor({
      element: document.createElement("div"),
      extensions: [StarterKit, ExternalReference().baseNodeCreate()],
      content: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: `/granola ${initialQuery}` }] },
        ],
      },
      editorProps: {
        attributes: { "aria-label": "Granola search story composer" },
        handleKeyDown: (_view, event) => open && (search?.onKeyDown({ event }) ?? false),
      },
      onUpdate: ({ editor: current }) => {
        query = current.getText().replace(/^\/granola\s?/, "");
      },
    });
    editor = instance;

    return () => instance.destroy();
  });
</script>

{#if editor}
  {@const currentEditor = editor}
  <div class="w-[22rem] max-w-full space-y-2 text-foreground">
    <div
      class="rounded-lg border bg-background p-3 text-sm"
      {@attach (element) => { element.append(currentEditor.view.dom); }}
    ></div>
    {#if open}
      <GranolaSearch
        bind:this={search}
        editor={currentEditor}
        {adapter}
        {query}
        range={{ from: 1, to: 10 + query.length }}
        dismiss={() => { open = false; }}
      />
    {/if}
  </div>
{/if}
