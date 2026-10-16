<script lang="ts">
  import type { BlockUiFrameHost } from "./types.ts";
  import { Render } from "@humanspeak/svelte-render";
  import {
    blockUiSchema,
    getBlockUiExtensions,
    sanitizeBlockUiDocument,
  } from "@reintersect/tiptap/isomorphic/blockUi";
  import { setIsPhoneContext } from "@reintersect/ui/isMobile";
  import { Node as ProseMirrorNode } from "@tiptap/pm/model";
  import { untrack } from "svelte";
  import { provideContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
  import { setBlockUiAssetAdapter } from "#svelte/nodes/blockUi/data/assets.ts";
  import { blockUiNodeRenderers } from "#svelte/nodes/blockUi/index.ts";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { renderToSvelteComponent } from "#svelte/staticRenderer/svelteStaticRenderer.ts";
  import { tiptapContentClass } from "#svelte/tiptapContentClass.ts";
  import { provideBlockUiFrame } from "./host.ts";
  import { STORY_ASSETS, STORY_HOST } from "./storyTree.ts";
  import { onStoryUpgrade } from "./storyUpgrade.ts";

  interface Props {
    tree: unknown;
    host?: BlockUiFrameHost;
    width?: "narrow" | "thread" | "wide";
    surface?: "page" | "thread";
    theme?: "light" | "dark";
    dir?: "ltr" | "rtl";
    hydrationGate?: boolean;
    live?: boolean;
  }

  const {
    tree,
    host = STORY_HOST,
    width = "thread",
    surface = "page",
    theme,
    dir,
    hydrationGate = false,
    live = true,
  }: Props = $props();

  const BLOCK_WIDTH_PX = { narrow: 320, thread: 560, wide: 880 };

  setIsPhoneContext();
  setBlockUiAssetAdapter(STORY_ASSETS);
  provideBlockUiFrame(() => host);

  let upgraded = $state(false);

  setRichContentInteractive(() => live || upgraded);

  if (untrack(() => hydrationGate)) provideContentHydration();

  const rendered = $derived(
    renderToSvelteComponent({
      content: ProseMirrorNode.fromJSON(blockUiSchema(), sanitizeBlockUiDocument(tree)),
      extensions: getBlockUiExtensions(),
      nodeRenderers: blockUiNodeRenderers(),
    }),
  );
</script>

<div
  class={{ dark: theme === "dark" }}
  {dir}
  data-story-live={live || upgraded}
  {@attach onStoryUpgrade(() => (upgraded = true))}
>
  <div
    class="w-full bg-background p-4 text-foreground"
    style:max-width={`${BLOCK_WIDTH_PX[width] + 32}px`}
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
</div>
