<script lang="ts">
  import { setIsPhoneContext } from "@reintersect/ui";
  import MoveCallDialog from "./MoveCallDialog.svelte";

  interface Props {
    scheduledFor: number;
    durationMinutes: number | null;
  }

  const { scheduledFor, durationMinutes }: Props = $props();

  setIsPhoneContext();

  let open = $state(true);
</script>

<MoveCallDialog
  bind:open
  callId="call-scheduled"
  {scheduledFor}
  {durationMinutes}
  onSave={() => undefined}
/>
