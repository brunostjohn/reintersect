<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import StatusChip from "./StatusChip.svelte";

  let { open = $bindable(false), ...props }: ComponentProps<typeof StatusChip> = $props();

  setIsPhoneContext();
</script>

<StatusChip {...props} bind:open />
