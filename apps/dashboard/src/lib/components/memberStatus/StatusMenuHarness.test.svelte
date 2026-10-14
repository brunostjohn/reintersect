<script lang="ts">
  import type { ActiveCustomStatus } from "@reintersect/effect/schema";
  import type { ActivePresenceOverride } from "$lib/presence/types";
  import { DropdownContextMenu, setIsPhoneContext } from "@reintersect/ui";
  import StatusMenuItems from "./StatusMenuItems.svelte";

  interface Props {
    customStatus?: ActiveCustomStatus | null;
    presenceOverride?: ActivePresenceOverride | null;
    onEditStatus?: () => void;
  }

  const {
    customStatus = null,
    presenceOverride = null,
    onEditStatus = () => undefined,
  }: Props = $props();

  setIsPhoneContext();
</script>

<DropdownContextMenu.Root dropdownOpen>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>Account</DropdownContextMenu.Button>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content mobileAccessibleLabel="Account">
    <StatusMenuItems
      {customStatus}
      inCall={false}
      {presenceOverride}
      timeZone="Europe/Dublin"
      {onEditStatus}
    />
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
