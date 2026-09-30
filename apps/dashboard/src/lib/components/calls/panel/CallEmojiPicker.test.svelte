<script lang="ts">
  import type { CustomEmojiPickSurface } from "@reintersect/tiptap-svelte";
  import type { CallViewerKind } from "$lib/components/calls/types";
  import type { EmojiPick } from "$lib/customEmoji";
  import { setIsPhoneContext } from "@reintersect/ui";
  import CallEmojiPicker from "./CallEmojiPicker.svelte";

  interface Props {
    viewer: CallViewerKind;
    surface?: CustomEmojiPickSurface;
    open?: boolean;
    onPick: (pick: EmojiPick) => void;
  }

  let { viewer, surface = "reaction", open = $bindable(false), onPick }: Props = $props();

  setIsPhoneContext();
</script>

<CallEmojiPicker bind:open {viewer} {surface} teamId="team-test" {onPick}>
  {#snippet trigger(props)}
    <button type="button" {...props} data-testid="pickerTrigger">+</button>
  {/snippet}
</CallEmojiPicker>
