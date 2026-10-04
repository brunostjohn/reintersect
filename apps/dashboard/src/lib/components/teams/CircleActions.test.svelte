<script lang="ts">
  import type { CircleNotificationMute } from "$lib/hooks";
  import { DropdownContextMenu } from "@reintersect/ui";
  import CircleActions from "./CircleActions.svelte";

  interface Props {
    menu: "dropdown" | "contextMenu";
    onConnectRequest?: (connectionId: string | undefined) => void;
  }

  const { menu, onConnectRequest }: Props = $props();

  const circleMute: CircleNotificationMute = {
    isReady: true,
    isMuted: false,
    isPending: false,
    mutedAt: null,
    mutedUntil: null,
    setMute: () => Promise.resolve(true),
  };
</script>

<DropdownContextMenu.Root
  dropdownOpen={menu === "dropdown"}
  contextMenuOpen={menu === "contextMenu"}
>
  <DropdownContextMenu.Area>
    <span>Circle</span>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content mobileAccessibleLabel="Circle actions" preventScroll={false}>
    <CircleActions
      slug="product"
      {circleMute}
      notificationMode="relevant"
      onLeaveRequest={() => {}}
      {onConnectRequest}
    />
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
