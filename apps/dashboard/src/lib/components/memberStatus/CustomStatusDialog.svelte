<script lang="ts">
  import type { ActiveCustomStatus } from "@reintersect/effect/schema";
  import { m } from "@reintersect/copy/messages";
  import { ResponsiveDialog } from "@reintersect/ui";
  import { watch } from "runed";
  import CustomStatusForm from "./CustomStatusForm.svelte";

  interface Props {
    open: boolean;
    status: ActiveCustomStatus | null;
    timeZone: string;
  }

  let { open = $bindable(false), status, timeZone }: Props = $props();

  let session = $state(0);

  watch.pre(
    () => open,
    (isOpen) => {
      if (isOpen) session += 1;
    },
  );
</script>

<ResponsiveDialog.Root variant="alert" bind:open drawerRepositionInputs={false}>
  <ResponsiveDialog.Content
    class="flex max-h-[90dvh] flex-col gap-0 overflow-clip p-0"
    dialogClass="sm:max-w-md"
    drawerClass="max-h-[92dvh]"
  >
    <ResponsiveDialog.Header class="shrink-0 p-5 pb-2.5 text-left">
      <ResponsiveDialog.Title>{m.member_status_dialog_title()}</ResponsiveDialog.Title>
      <ResponsiveDialog.Description
        >{m.member_status_dialog_description()}</ResponsiveDialog.Description
      >
    </ResponsiveDialog.Header>
    {#key session}
      <CustomStatusForm {status} {timeZone} onDone={() => (open = false)} />
    {/key}
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
