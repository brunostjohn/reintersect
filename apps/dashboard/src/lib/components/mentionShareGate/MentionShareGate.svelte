<script lang="ts">
  import type { MentionShareGateController } from "./useMentionShareGate.svelte";
  import MentionShareGateDialog from "./MentionShareGateDialog.svelte";

  interface Props {
    gate: MentionShareGateController;
  }

  const { gate }: Props = $props();
</script>

<MentionShareGateDialog
  open={gate.open}
  audienceName={gate.audienceName}
  canShare={gate.canShare}
  conversations={gate.conversations}
  failed={gate.failed}
  sharing={gate.sharing}
  onCancel={gate.cancel}
  onShare={() => void gate.shareAndContinue()}
  onSkip={gate.continueWithoutSharing}
/>
