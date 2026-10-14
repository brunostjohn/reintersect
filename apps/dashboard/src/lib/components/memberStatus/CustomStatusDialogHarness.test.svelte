<script lang="ts">
  import type { ActiveCustomStatus } from "@reintersect/effect/schema";
  import { setIsPhoneContext } from "@reintersect/ui";
  import CustomStatusDialog from "./CustomStatusDialog.svelte";

  interface Props {
    status?: ActiveCustomStatus | null;
  }

  const { status = null }: Props = $props();

  let open = $state(true);

  setIsPhoneContext();
</script>

<span data-dialog-open={open}></span>
<CustomStatusDialog bind:open {status} timeZone="Europe/Dublin" />
