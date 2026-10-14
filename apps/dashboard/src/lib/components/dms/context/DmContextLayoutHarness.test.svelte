<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import DmContextLayout from "./DmContextLayout.svelte";
  import { clampDmContextSize, DM_CONTEXT_DEFAULT_PERCENT } from "./dmContextOpen.svelte";

  interface Props {
    onchatmount: () => void;
    onchatdestroy: () => void;
  }

  const { onchatmount, onchatdestroy }: Props = $props();

  let enabled = $state(false);
  let open = $state(false);
  let size = $state(DM_CONTEXT_DEFAULT_PERCENT);

  const chatProbe: Attachment = () => {
    onchatmount();

    return onchatdestroy;
  };

  export const setEnabled = (next: boolean) => {
    enabled = next;
  };
  export const setOpen = (next: boolean) => {
    open = next;
  };
  export const storedSize = () => size;
</script>

<DmContextLayout
  {enabled}
  {open}
  {size}
  onsize={(next) => {
    size = clampDmContextSize(next);
  }}
  onclose={() => {
    open = false;
  }}
>
  <div data-test-chat="" {@attach chatProbe}></div>

  {#snippet pane(placement)}
    <div data-test-panel={placement}></div>
  {/snippet}
</DmContextLayout>
