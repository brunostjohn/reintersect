<script lang="ts">
  import type {
    IntegrationBlockAudienceSlot,
    IntegrationBlockMode,
    IntegrationBlockTally,
    IntegrationBlockViewerValue,
  } from "#svelte/nodes/blockUi/context/index.ts";
  import type { StoryDispatch, StorySearch } from "./storyBackend.svelte";
  import { Render } from "@humanspeak/svelte-render";
  import {
    blockUiSchema,
    getBlockUiExtensions,
    sanitizeBlockUiDocument,
  } from "@reintersect/tiptap/isomorphic/blockUi";
  import { Node as ProseMirrorNode } from "@tiptap/pm/model";
  import { untrack } from "svelte";
  import {
    IntegrationBlockStore,
    provideIntegrationBlock,
    setIntegrationBlockActionsAdapter,
    setIntegrationBlockDataAdapter,
  } from "#svelte/nodes/blockUi/context/index.ts";
  import { provideBlockUiFrame } from "#svelte/nodes/blockUi/frame/host.ts";
  import { STORY_HOST } from "#svelte/nodes/blockUi/frame/storyTree.ts";
  import { onStoryUpgrade } from "#svelte/nodes/blockUi/frame/storyUpgrade.ts";
  import { blockUiNodeRenderers } from "#svelte/nodes/blockUi/index.ts";
  import { provideAudienceSlots } from "#svelte/nodes/integrationBlock/audienceSlot/slots.ts";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { renderToSvelteComponent } from "#svelte/staticRenderer/svelteStaticRenderer.ts";
  import { tiptapContentClass } from "#svelte/tiptapContentClass.ts";
  import { StoryBlockBackend } from "./storyBackend.svelte";

  interface Props {
    tree: unknown;
    mode?: IntegrationBlockMode["kind"];
    reason?: string;
    final?: boolean;
    adapters?: boolean;
    dispatch?: StoryDispatch;
    search?: StorySearch;
    fieldErrors?: { readonly [input: string]: string };
    viewerValues?: ReadonlyArray<IntegrationBlockViewerValue>;
    tallies?: ReadonlyArray<IntegrationBlockTally>;
    talliesLoading?: boolean;
    slots?: ReadonlyArray<IntegrationBlockAudienceSlot>;
    width?: "tiny" | "narrow" | "thread";
    surface?: "page" | "thread";
    live?: boolean;
  }

  const {
    tree,
    mode = "interactive",
    reason = "Only circle members can act on this block",
    final = false,
    adapters = true,
    dispatch = "completed",
    search = "results",
    fieldErrors = {},
    viewerValues = [],
    tallies = [],
    talliesLoading = false,
    slots = [],
    width = "thread",
    surface = "page",
    live = true,
  }: Props = $props();

  const WIDTH_CLASS = {
    tiny: "max-w-[300px]",
    narrow: "max-w-[340px]",
    thread: "max-w-[640px]",
  } as const;

  const backend = new StoryBlockBackend(
    untrack(() => ({ viewerValues, tallies, talliesLoading, dispatch, search, fieldErrors })),
  );

  const resolvedMode = $derived<IntegrationBlockMode>(
    mode === "cannot-act" ? { kind: "cannot-act", reason } : { kind: mode },
  );

  if (untrack(() => adapters)) {
    setIntegrationBlockDataAdapter(backend.data);
    setIntegrationBlockActionsAdapter(backend.actions);
  }

  provideBlockUiFrame(() => STORY_HOST);

  let upgraded = $state(false);

  setRichContentInteractive(() => live || upgraded);
  provideAudienceSlots(() => slots);
  provideIntegrationBlock({
    blockId: () => "story-block",
    mode: () => resolvedMode,
    block: () => ({ id: "story-block", revision: 1, final }),
    store: new IntegrationBlockStore("story-block"),
  });

  const rendered = $derived(
    renderToSvelteComponent({
      content: ProseMirrorNode.fromJSON(blockUiSchema(), sanitizeBlockUiDocument(tree)),
      extensions: getBlockUiExtensions(),
      nodeRenderers: blockUiNodeRenderers(),
    }),
  );
</script>

<div
  class={["w-full bg-background p-4 text-foreground", WIDTH_CLASS[width]]}
  data-story-live={live || upgraded}
  {@attach onStoryUpgrade(() => (upgraded = true))}
>
  <div
    class={[
      tiptapContentClass({ readOnly: true }),
      surface === "thread" &&
        "rounded-xl border-x bg-muted/50 px-4 py-1 [--thread-edge:color-mix(in_srgb,theme(colors.card.foreground)_15%,transparent)] [--thread-rule:color-mix(in_srgb,theme(colors.card.foreground)_10%,transparent)] [--thread-surface:color-mix(in_srgb,theme(colors.muted.DEFAULT)_50%,theme(colors.background))]",
    ]}
  >
    <Render of={rendered} />
  </div>
</div>
