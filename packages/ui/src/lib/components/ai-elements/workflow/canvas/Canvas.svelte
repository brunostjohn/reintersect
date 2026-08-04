<script lang="ts">
  import { Background, SvelteFlow, type SvelteFlowProps } from "@xyflow/svelte";

  import "@xyflow/svelte/dist/style.css";

  import { mode } from "mode-watcher";
  import Controls from "#lib/components/ai-elements/workflow/controls/Controls.svelte";
  import type { Snippet } from "svelte";

  type CanvasProps = SvelteFlowProps & {
    children?: Snippet;
  };
  let {
    children,
    nodes = $bindable([]),
    edges = $bindable([]),
    ...restProps
  }: CanvasProps = $props();
</script>

<SvelteFlow colorMode={mode.current} bind:nodes bind:edges fitView zoomOnDoubleClick {...restProps}>
  <!-- panOnDrag={false} panOnScroll -->
  <Controls />
  <Background bgColor="hsl(var(--sidebar-background))" />
  {@render children?.()}
</SvelteFlow>
