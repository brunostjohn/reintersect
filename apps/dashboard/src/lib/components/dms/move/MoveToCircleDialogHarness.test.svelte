<script lang="ts">
  import type { DmSharedCircleRow } from "@reintersect/zero";
  import type { MovePreviewLine } from "./moveRequests";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { setContext } from "svelte";
  import MoveToCircleDialog from "./MoveToCircleDialog.svelte";

  type HarnessCircle = Pick<DmSharedCircleRow, "id" | "name" | "emoji" | "kind" | "connectPeer">;

  interface Props {
    circles: ReadonlyArray<HarnessCircle>;
  }

  const { circles }: Props = $props();

  const NOW = Date.parse("2026-10-13T10:00:00.000Z");
  const LINES: ReadonlyArray<MovePreviewLine> = [
    { messageId: "dm-message-1", author: null, at: NOW - 60_000, text: "Offsite on the 14th?" },
  ];

  let open = $state(true);

  setIsPhoneContext();
  setContext("move-dialog-circles", {
    get current() {
      return circles;
    },
    complete: true,
    error: undefined,
  });
</script>

<MoveToCircleDialog
  bind:open
  partnerId="member-partner"
  partnerName="Ada"
  lines={LINES}
  now={NOW}
  onsent={() => (open = false)}
/>
