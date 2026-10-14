<script lang="ts">
  import { Tooltip } from "@reintersect/ui";
  import DmTopbarMenu from "./DmTopbarMenu.svelte";

  interface Props {
    partnerId: string;
  }

  const { partnerId }: Props = $props();
</script>

<Tooltip.Provider>
  <DmTopbarMenu {partnerId} />
</Tooltip.Provider>
