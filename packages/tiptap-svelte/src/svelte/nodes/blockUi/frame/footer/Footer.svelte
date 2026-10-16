<script lang="ts">
  import type { Snippet } from "svelte";
  import { BLOCK_UI_FLOW_CLASS } from "#svelte/nodes/blockUi/primitives/visual.ts";
  import { provideFooterText } from "./footerText.ts";

  interface Props {
    children?: Snippet;
  }

  const { children }: Props = $props();

  provideFooterText();
</script>

<div data-type="uiFooter" class={BLOCK_UI_FLOW_CLASS}>{@render children?.()}</div>
