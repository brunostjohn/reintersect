<script lang="ts">
  import type { IntegrationBlockActionsAdapter } from "#svelte/nodes/blockUi/context/index.ts";
  import { Render } from "@humanspeak/svelte-render";
  import {
    blockUiSchema,
    getBlockUiExtensions,
    sanitizeBlockUiDocument,
  } from "@reintersect/tiptap/isomorphic/blockUi";
  import * as Tooltip from "@reintersect/ui/components/Tooltip";
  import { Node as ProseMirrorNode } from "@tiptap/pm/model";
  import { untrack } from "svelte";
  import {
    IntegrationBlockStore,
    provideIntegrationBlock,
    setIntegrationBlockActionsAdapter,
  } from "#svelte/nodes/blockUi/context/index.ts";
  import { blockUiNodeRenderers } from "#svelte/nodes/blockUi/index.ts";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { renderToSvelteComponent } from "#svelte/staticRenderer/svelteStaticRenderer.ts";

  interface Props {
    tree: unknown;
    actions: IntegrationBlockActionsAdapter;
  }

  const { tree, actions }: Props = $props();

  let live = $state(false);

  setRichContentInteractive(() => live);
  setIntegrationBlockActionsAdapter(untrack(() => actions));
  provideIntegrationBlock({
    blockId: () => "block",
    mode: () => ({ kind: "interactive" }),
    block: () => ({ id: "block", revision: 1, final: false }),
    store: new IntegrationBlockStore("block"),
  });

  const rendered = $derived(
    renderToSvelteComponent({
      content: ProseMirrorNode.fromJSON(blockUiSchema(), sanitizeBlockUiDocument(tree)),
      extensions: getBlockUiExtensions(),
      nodeRenderers: blockUiNodeRenderers(),
    }),
  );
</script>

<!-- svelte-ignore a11y_consider_explicit_label -->
<button type="button" data-flip-row onclick={() => (live = !live)}></button>
<Tooltip.Provider>
  <Render of={rendered} />
</Tooltip.Provider>
