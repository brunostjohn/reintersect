<script module lang="ts">
  type StoryWidth = "narrow" | "regular" | "wide";

  const WIDTH_CLASS = {
    narrow: "max-w-[22rem]",
    regular: "max-w-[37rem]",
    wide: "max-w-2xl",
  } as const satisfies { readonly [Width in StoryWidth]: string };
</script>

<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { IntegrationBlockMode } from "#svelte/nodes/blockUi/context/index.ts";
  import { Render } from "@humanspeak/svelte-render";
  import {
    blockUiSchema,
    getBlockUiExtensions,
    sanitizeBlockUiDocument,
  } from "@reintersect/tiptap/isomorphic/blockUi";
  import { setIsPhoneContext } from "@reintersect/ui/isMobile";
  import { cn } from "@reintersect/ui/utils";
  import { Node } from "@tiptap/pm/model";
  import { untrack } from "svelte";
  import { provideContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
  import {
    IntegrationBlockStore,
    provideIntegrationBlock,
    setIntegrationBlockActionsAdapter,
  } from "#svelte/nodes/blockUi/context/index.ts";
  import { onStoryUpgrade } from "#svelte/nodes/blockUi/frame/storyUpgrade.ts";
  import { BLOCK_UI_INLINE_MARKS_CLASS } from "#svelte/nodes/blockUi/primitives/visual.ts";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { renderToSvelteComponent } from "#svelte/staticRenderer/svelteStaticRenderer.ts";
  import { setBlockUiAssetAdapter } from "./assets.ts";
  import { blockUiDataRenderers } from "./index.ts";
  import { STORY_ASSETS, STORY_RESPONSIVE_ASSETS } from "./storyNodes.ts";

  interface Props {
    content: ReadonlyArray<JSONContent>;
    theme?: "light" | "dark";
    width?: StoryWidth;
    mode?: IntegrationBlockMode["kind"];
    assets?: boolean | "responsive";
    live?: boolean;
  }

  const { content, theme, width = "regular", mode, assets = true, live = true }: Props = $props();

  const initialMode = untrack(() => mode);
  const initialAssets = untrack(() => assets);

  setIsPhoneContext();
  provideContentHydration();

  let upgraded = $state(false);

  setRichContentInteractive(() => live || upgraded);

  if (initialAssets) {
    setBlockUiAssetAdapter(initialAssets === "responsive" ? STORY_RESPONSIVE_ASSETS : STORY_ASSETS);
  }

  if (initialMode !== undefined) {
    setIntegrationBlockActionsAdapter({
      dispatch: () =>
        new Promise((resolve) => setTimeout(() => resolve({ status: "completed" }), 600)),
      setViewerValue: () => undefined,
      reopen: () => undefined,
      searchOptions: () => Promise.resolve({ status: "completed", options: [] }),
    });
    provideIntegrationBlock({
      blockId: () => "story_block",
      mode: () =>
        initialMode === "cannot-act"
          ? { kind: "cannot-act", reason: "Only workspace admins can do this." }
          : { kind: initialMode },
      block: () => ({ id: "story_block", revision: 1, final: false }),
      store: new IntegrationBlockStore("story_block"),
    });
  }

  const renderer = $derived(
    renderToSvelteComponent({
      content: Node.fromJSON(
        blockUiSchema(),
        sanitizeBlockUiDocument({
          type: "uiBlock",
          attrs: { catalog: 1, summary: "Story block" },
          content,
        }),
      ),
      extensions: getBlockUiExtensions(),
      nodeRenderers: blockUiDataRenderers,
    }),
  );
</script>

<div
  class={cn(theme === "dark" && "dark")}
  data-story-live={live || upgraded}
  {@attach onStoryUpgrade(() => (upgraded = true))}
>
  <div
    class={cn(
      "@container bg-background p-4 text-sm leading-5 text-foreground [&_[data-type=uiBlock]]:flex [&_[data-type=uiBlock]]:flex-col [&_[data-type=uiBlock]]:gap-4",
      BLOCK_UI_INLINE_MARKS_CLASS,
      WIDTH_CLASS[width],
    )}
    data-story-width={width}
  >
    <Render of={renderer} />
  </div>
</div>
