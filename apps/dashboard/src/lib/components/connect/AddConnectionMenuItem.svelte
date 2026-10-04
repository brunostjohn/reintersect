<script lang="ts">
  import Link2 from "@lucide/svelte/icons/link-2";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import { useConnectFlag } from "./useConnectFlag.svelte";

  interface Props {
    teamId: string;
    onSelect: (connectionId: string | undefined) => void;
  }

  const { teamId, onSelect }: Props = $props();

  const connectFlag = useConnectFlag();
  const connectionQuery = useZeroQuery(() => queries.connect.forCircle({ teamId }));

  const own = $derived(connectionQuery.current);
  const canConnect = $derived(
    connectFlag.flagValue === true && (connectionQuery.notFound || own?.role === "host"),
  );
</script>

{#if canConnect}
  <DropdownContextMenu.Item onSelect={() => onSelect(own?.connectionId)}>
    <Link2 class="mr-2 size-4" />
    <span>{m.circles_actions_add_connection()}</span>
  </DropdownContextMenu.Item>
{/if}
