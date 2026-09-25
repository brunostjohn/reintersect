<script lang="ts">
  import type { AppStreamSettingsRowData } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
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
    errorMessage: m.settings_circle_apps_revoke_failed(),
    onSuccess: () => {
      onOpenChange(false);
    },
  }));
</script>

<AlertDialog.Root {open} {onOpenChange}>
  <AlertDialog.Content escapeKeydownBehavior={revoke.isPending ? "ignore" : "close"}>
    <AlertDialog.Header>
      <AlertDialog.Title>
        {m.settings_circle_apps_revoke_title({ name: stream.name })}
      </AlertDialog.Title>
      <AlertDialog.Description>
        {m.settings_circle_apps_revoke_description()}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={revoke.isPending}>
        {m.settings_circle_apps_revoke_keep()}
      </AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={revoke.isPending}
        onclick={() => void revoke.mutate({ id: stream.id })}
      >
        {#if revoke.isPending}
          <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" />
          {m.settings_circle_apps_revoking()}
        {:else}
          {m.settings_circle_apps_revoke_confirm()}
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
