<script lang="ts">
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, buttonVariants } from "@reintersect/ui";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import CallSpinner from "$lib/components/calls/stage/CallSpinner.svelte";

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
      <AlertDialog.Title>{m.calls_recap_delete_title()}</AlertDialog.Title>
      <AlertDialog.Description>
        {m.calls_recap_delete_description({ noun: callNoun() })}
      </AlertDialog.Description>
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
          <Trash2 aria-hidden="true" />
        {/if}
        {m.common_actions_delete()}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
