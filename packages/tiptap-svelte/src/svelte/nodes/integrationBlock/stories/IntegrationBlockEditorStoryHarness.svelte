<script lang="ts">
  import {
    documentNode,
    makeIntegrationBlockNode,
    textParagraphNode,
  } from "@reintersect/tiptap/isomorphic";
  import { untrack } from "svelte";
  import { createTiptap } from "#svelte/editor/createTiptap.svelte.ts";
  import Tiptap from "#svelte/editor/Tiptap.svelte";
  import { DEPLOY_ATTRS, DEPLOY_TREE, STORY_APP } from "./storyBlocks.ts";
  import { provideStoryIntegrationHost } from "./storyHost.svelte.ts";

  interface Props {
    editable?: boolean;
  }

  const { editable = true }: Props = $props();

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
    app: STORY_APP,
  });

  const tiptap = createTiptap({
    type: "posts",
    editable: untrack(() => editable),
    content: documentNode([
      textParagraphNode("Canary looks healthy. Promote when you're happy with it."),
      makeIntegrationBlockNode(DEPLOY_ATTRS),
      textParagraphNode("I'll watch the error rates for the next hour."),
    ]),
  });
</script>

<div class="bg-background p-6 text-foreground">
  <div class="w-[640px] max-w-full rounded-xl border bg-background p-4">
    <Tiptap controller={tiptap} disableDragHandle />
  </div>
</div>
