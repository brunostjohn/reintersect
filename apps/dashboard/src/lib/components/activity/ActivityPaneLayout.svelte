<script module lang="ts">
  const RESIZE_KEYS = new Set(["ArrowLeft", "ArrowRight", "Home", "End"]);
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { cn, IsTabletOrBelow, Resizable } from "@reintersect/ui";
  import { innerWidth } from "svelte/reactivity/window";
  import { activityListWidthFromSize, activityPaneSizes } from "./activityListWidth";
  import { useActivityListWidth } from "./activityListWidth.svelte";

  interface Props {
    width: number;
    wide: boolean;
    listHidden: boolean;
    detailShown: boolean;
    list: Snippet;
    detail: Snippet;
  }

  const { width, wide, listHidden, detailShown, list, detail }: Props = $props();

  const isTabletOrBelow = new IsTabletOrBelow();
  const listWidth = useActivityListWidth();

  const resizable = $derived(wide && !isTabletOrBelow.current);
  const groupWidth = $derived(width > 0 ? width : (innerWidth.current ?? 0));
  const sizes = $derived(activityPaneSizes({ width: listWidth.width, groupWidth }));

  const previewLayout = ([size, rest]: number[]) => {
    if (size === undefined || rest === undefined || groupWidth <= 0) return;

    listWidth.preview(activityListWidthFromSize({ size, groupWidth }));
  };

  const settleDrag = (dragging: boolean) => {
    if (dragging) listWidth.discard();
    else listWidth.commit();
  };

  const settleKeyboard = (event: KeyboardEvent) => {
    if (RESIZE_KEYS.has(event.key)) listWidth.commit();
  };
</script>

{#if resizable}
  <Resizable.PaneGroup
    direction="horizontal"
    keyboardResizeBy={sizes.keyboardStep}
    onLayoutChange={previewLayout}
    class="min-h-0 min-w-0"
  >
    <Resizable.Pane
      order={1}
      defaultSize={sizes.size}
      minSize={sizes.min}
      maxSize={sizes.max}
      class="flex min-h-0 min-w-0 flex-col"
      data-activity-list-pane=""
    >
      {@render list()}
    </Resizable.Pane>
    <Resizable.Handle
      aria-label={m.activity_resize_handle()}
      onDraggingChange={settleDrag}
      onkeyup={settleKeyboard}
      class="bg-border/70 transition-colors hover:bg-border data-[active]:bg-border"
    />
    <Resizable.Pane
      order={2}
      defaultSize={100 - sizes.size}
      minSize={sizes.detailMin}
      class="flex min-h-0 min-w-0 flex-col"
    >
      {@render detail()}
    </Resizable.Pane>
  </Resizable.PaneGroup>
{:else}
  <div
    class={cn(
      "flex min-h-0 w-full shrink-0 flex-col [@container_activity_(min-width:48rem)]:w-[22rem] [@container_activity_(min-width:48rem)]:border-e [@container_activity_(min-width:48rem)]:border-border/70",
      listHidden && "hidden",
    )}
    data-activity-list-pane=""
  >
    {@render list()}
  </div>

  {#if detailShown}
    {@render detail()}
  {/if}
{/if}
