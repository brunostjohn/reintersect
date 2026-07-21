<script lang="ts">
  import type { Snippet } from "svelte";
  import { setContext } from "svelte";
  import { contextMenuContextKey, triggerDropdownContextKey } from "./contextKeys";

  interface Props {
    children?: Snippet;
    triggerDropdown?: () => void;
  }

  const { children, triggerDropdown }: Props = $props();

  setContext(contextMenuContextKey, true);
  setContext(triggerDropdownContextKey, () => triggerDropdown?.());
</script>

{@render children?.()}
