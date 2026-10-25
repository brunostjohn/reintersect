<script lang="ts">
  import PhoneOff from "@lucide/svelte/icons/phone-off";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, buttonVariants } from "@reintersect/ui";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import CallSpinner from "./CallSpinner.svelte";

  interface Props {
    open?: boolean;
    pending?: boolean;
    onConfirm: () => void;
  }

  let { open = $bindable(false), pending = false, onConfirm }: Props = $props();

  const callNoun = useCallNoun();
</script>

<AlertDialog.Root bind:open={() => open, (next) => (open = next || pending)}>
  <AlertDialog.Content class="max-w-md">
    <AlertDialog.Header>
      <AlertDialog.Title>{m.calls_stage_end_dialog_title({ noun: callNoun() })}</AlertDialog.Title>
      <AlertDialog.Description>{m.calls_stage_end_dialog_description()}</AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={pending}>
        {#snippet child({ props })}
          <button type="button" {...props} disabled={pending}>{m.common_actions_cancel()}</button>
        {/snippet}
      </AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={pending}
        aria-busy={pending || undefined}
        onclick={onConfirm}
      >
        {#if pending}
          <CallSpinner class="size-4 [&_svg]:!size-4" />
        {:else}
          <PhoneOff aria-hidden="true" />
        {/if}
        {m.calls_stage_end_for_everyone()}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
