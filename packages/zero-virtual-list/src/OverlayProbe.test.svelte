<script lang="ts">
  import { useComposerAnchor } from "./composerAnchor.svelte";
  import { useRowRemeasure } from "./rowRemeasure";

  const anchor = useComposerAnchor();
  const remeasure = useRowRemeasure();

  export const holdKey = (key: string) => anchor?.hold(key);
  export const remeasureElement = (element: HTMLElement) => remeasure?.(element);
</script>

<span data-testid="overlay-context-probe" data-anchor={anchor !== undefined}></span>
