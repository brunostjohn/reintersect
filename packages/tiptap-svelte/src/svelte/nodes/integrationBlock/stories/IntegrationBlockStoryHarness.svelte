<script lang="ts">
  import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
  import type { IntegrationBlockInactiveReason } from "@reintersect/tiptap/isomorphic/blockUiView";
  import type {
    DispatchFailureReason,
    IntegrationBlockAudienceSlot,
  } from "#svelte/nodes/blockUi/context/index.ts";
  import type { BlockUiAttribution } from "#svelte/nodes/blockUi/frame/types.ts";
  import type { StoryRowState } from "./storyHost.svelte.ts";
  import * as Tooltip from "@reintersect/ui/components/Tooltip";
  import { untrack } from "svelte";
  import IntegrationBlockNode from "#svelte/nodes/integrationBlock/IntegrationBlockNode.svelte";
  import { tiptapContentClass } from "#svelte/tiptapContentClass.ts";
  import { DEPLOY_ATTRS, DEPLOY_TREE, STORY_APP } from "./storyBlocks.ts";
  import { provideStoryIntegrationHost } from "./storyHost.svelte.ts";

  interface Props {
    attrs?: IntegrationBlockAttrs;
    tree?: unknown;
    row?: StoryRowState;
    host?: "interactive" | "static" | "editing";
    final?: boolean;
    reopenable?: boolean;
    canReopen?: boolean;
    slots?: ReadonlyArray<IntegrationBlockAudienceSlot>;
    staleAfter?: number | null;
    adapters?: boolean;
    app?: BlockUiAttribution;
    mirror?: BlockUiAttribution;
    developer?: string;
    inactive?: IntegrationBlockInactiveReason;
    dispatchFailure?: DispatchFailureReason;
    width?: "narrow" | "thread";
    surface?: "page" | "thread";
    onReopen?: (blockId: string) => void;
    onRefresh?: (blockId: string) => void;
  }

  const {
    attrs = DEPLOY_ATTRS,
    tree = DEPLOY_TREE,
    row = "ready",
    host = "interactive",
    final = false,
    reopenable = false,
    canReopen = false,
    slots = [],
    staleAfter = null,
    adapters = true,
    app = STORY_APP,
    mirror,
    developer,
    inactive,
    dispatchFailure,
    width = "thread",
    surface = "page",
    onReopen,
    onRefresh,
  }: Props = $props();

  provideStoryIntegrationHost(
    untrack(() => ({
      row: {
        id: attrs.blockId,
        summary: attrs.summary,
        tree,
        final,
        reopenable,
        canReopen,
        slots,
        staleAfter,
        mirror,
        developerMemberId: developer,
        inactive,
      },
      state: row,
      readOnly: host === "static",
      adapters,
      app,
      dispatchFailure,
      onReopen,
      onRefresh,
    })),
  );
</script>

<Tooltip.Provider>
  <div
    class={[
      "w-full bg-background p-4 text-foreground",
      width === "narrow" ? "max-w-[340px]" : "max-w-[640px]",
    ]}
  >
    <div
      class={[
        tiptapContentClass({ readOnly: true }),
        surface === "thread" &&
          "rounded-xl border-x bg-muted/50 px-4 py-1 [--thread-edge:color-mix(in_srgb,theme(colors.card.foreground)_15%,transparent)] [--thread-rule:color-mix(in_srgb,theme(colors.card.foreground)_10%,transparent)] [--thread-surface:color-mix(in_srgb,theme(colors.muted.DEFAULT)_50%,theme(colors.background))]",
      ]}
    >
      <IntegrationBlockNode {attrs} editing={host === "editing"} />
    </div>
  </div>
</Tooltip.Provider>
