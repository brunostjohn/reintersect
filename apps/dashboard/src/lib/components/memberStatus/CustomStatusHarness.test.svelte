<script lang="ts">
  import type { MemberStatusSource } from "$lib/presence/types";
  import { Tooltip } from "@reintersect/ui";
  import { useMemberStatus } from "$lib/presence/customStatus.svelte";
  import CustomStatus from "./CustomStatus.svelte";

  interface Props {
    source: MemberStatusSource;
  }

  const { source }: Props = $props();

  const memberStatus = useMemberStatus(() => source);
</script>

<Tooltip.Provider delayDuration={0}>
  {#if memberStatus.displayed}
    <CustomStatus status={memberStatus.displayed} />
  {/if}
</Tooltip.Provider>
