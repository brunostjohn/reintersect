<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { BlockUiAttribution } from "#svelte/nodes/blockUi/frame/types.ts";
  import { documentNode, textParagraphNode } from "@reintersect/tiptap/isomorphic";
  import { onMount, untrack } from "svelte";
  import { createTiptap } from "#svelte/editor/createTiptap.svelte.ts";
  import Tiptap from "#svelte/editor/Tiptap.svelte";
  import IntegrationBlockPending from "#svelte/nodes/integrationBlock/IntegrationBlockPending.svelte";
  import {
    INTEGRATION_BLOCK_PLACEHOLDER,
    insertPendingIntegrationBlock,
  } from "#svelte/nodes/integrationBlock/placeholder.ts";
  import { tiptapContentClass } from "#svelte/tiptapContentClass.ts";
  import { DEPLOY_ATTRS, DEPLOY_TREE, STORY_APP } from "./storyBlocks.ts";
  import { provideStoryIntegrationHost } from "./storyHost.svelte.ts";

  const FILL_DELAY_MS = 1600;
  const COMMAND = "/acme";
  const LEAD = "Canary looks healthy. Promote when you're happy with it.";
  const FOLLOW = "I'll watch the error rates for the next hour.";

  interface Props {
    placement?: "frame" | "post" | "filling";
    theme?: "light" | "dark";
    width?: "narrow" | "thread";
    title?: string;
    app?: BlockUiAttribution;
  }

  const {
    placement = "frame",
    theme = "light",
    width = "thread",
    title = DEPLOY_ATTRS.title,
    app = STORY_APP,
  }: Props = $props();

  provideStoryIntegrationHost({
    row: {
      id: DEPLOY_ATTRS.blockId,
      summary: DEPLOY_ATTRS.summary,
      tree: DEPLOY_TREE,
      final: false,
      reopenable: false,
      canReopen: false,
      slots: [],
      staleAfter: null,
    },
    state: "ready",
    readOnly: false,
    adapters: true,
    app: untrack(() => app),
  });

  const pendingNode = (): JSONContent => ({
    type: INTEGRATION_BLOCK_PLACEHOLDER,
    attrs: { id: "pending_story", title, appName: app.name, iconUrl: app.iconUrl ?? null },
  });

  const tiptap = createTiptap({
    type: "posts",
    content: untrack(() =>
      placement === "filling"
        ? documentNode([textParagraphNode(LEAD), textParagraphNode(COMMAND)])
        : documentNode([textParagraphNode(LEAD), pendingNode(), textParagraphNode(FOLLOW)]),
    ),
  });

  onMount(() => {
    if (placement !== "filling") return;

    const { editor } = tiptap;
    const to = editor.state.doc.content.size - 1;

    void insertPendingIntegrationBlock({
      editor,
      range: { from: to - COMMAND.length, to },
      pending: { title, appName: app.name, iconUrl: app.iconUrl ?? null },
      insert: () =>
        new Promise((resolve) => setTimeout(() => resolve(DEPLOY_ATTRS), FILL_DELAY_MS)),
    });
  });
</script>

<div class={[theme === "dark" && "dark"]}>
  <div
    class={[
      "w-full bg-background p-6 text-foreground",
      width === "narrow" ? "max-w-[340px]" : "max-w-[688px]",
    ]}
  >
    {#if placement === "frame"}
      <div class={tiptapContentClass({ readOnly: true })}>
        <IntegrationBlockPending {title} {app} />
      </div>
    {:else}
      <div class="rounded-xl border bg-background p-4">
        <Tiptap controller={tiptap} disableDragHandle />
      </div>
    {/if}
  </div>
</div>
