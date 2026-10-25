<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { CHROME } from "./chrome";

  interface Props {
    class?: string;
  }

  const { class: className }: Props = $props();
</script>

<span
  role="img"
  aria-label={CHROME.agent}
  class={["inline-flex size-3.5 shrink-0 text-muted-foreground", className]}
>
  <Icon id="bot" size="100%" />
</span>
