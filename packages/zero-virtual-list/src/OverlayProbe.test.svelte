<script lang="ts">
  import { useComposerAnchor } from "./composerAnchor.svelte";

  const anchor = useComposerAnchor();

  export const holdKey = (key: string) => anchor?.hold(key);
</script>

<span data-testid="overlay-context-probe" data-anchor={anchor !== undefined}></span>
