<script lang="ts">
  import type { ComponentProps } from "svelte";
  import QuoteFrame from "./QuoteFrame.svelte";

  type Props = ComponentProps<typeof QuoteFrame>;

  const props: Props = $props();
</script>

<QuoteFrame {...props} />
