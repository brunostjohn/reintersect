<script lang="ts">
  import type { AppStreamSettingsRowData } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { AlertDialog, buttonVariants } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZeroMutation } from "$lib/components/zero";

  interface Props {
    open: boolean;
    stream: Pick<AppStreamSettingsRowData, "id" | "name">;
    onOpenChange: (open: boolean) => void;
  }

  const { open, stream, onOpenChange }: Props = $props();

  const revoke = useZeroMutation(() => ({
    mutator: mutators.appStream.revoke,
    errorMessage: "Couldn't revoke the stream.",
    onSuccess: () => {
      onOpenChange(false);
    },
  }));
</script>

<AlertDialog.Root {open} {onOpenChange}>
  <AlertDialog.Content escapeKeydownBehavior={revoke.isPending ? "ignore" : "close"}>
    <AlertDialog.Header>
      <AlertDialog.Title>Revoke {stream.name}?</AlertDialog.Title>
      <AlertDialog.Description>
        Its URL stops working right away. Conversations it posted stay in the circle.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={revoke.isPending}>Keep stream</AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={revoke.isPending}
        onclick={() => void revoke.mutate({ id: stream.id })}
      >
        {#if revoke.isPending}
          <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" />
          Revoking…
        {:else}
          Revoke stream
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
