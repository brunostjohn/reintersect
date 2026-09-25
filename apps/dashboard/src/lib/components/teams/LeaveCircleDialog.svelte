<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, Dialog } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useZero } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    teamId: string;
    isOwner: boolean;
    open: boolean;
  }

  let { teamId, isOwner, open = $bindable() }: Props = $props();

  let isPending = $state(false);

  const z = useZero();

  const handleLeave = async () => {
    try {
      isPending = true;
      const { client, server } = z.mutate(mutators.teamMember.leave({ teamId }));
      server.catch(standardErrorHandlerFactory(m.circles_leave_failed()));
      await client;

      open = false;
      await goto(resolve("/"));
    } catch (e) {
      isPending = false;
      standardErrorHandler(m.circles_leave_failed(), e);
    }
  };
</script>

<Dialog.Root bind:open>
  <Dialog.Content
    onClosed={() => (isPending = false)}
    escapeKeydownBehavior={isPending ? "ignore" : "close"}
    interactOutsideBehavior={isPending ? "ignore" : "close"}
  >
    <Dialog.Title>{m.circles_leave_title()}</Dialog.Title>
    <Dialog.Description>
      {#if isOwner}
        {m.circles_leave_owner_description()}
      {:else}
        {m.circles_leave_description()}
      {/if}
    </Dialog.Description>
    <Dialog.Footer class="mt-4 flex flex-col gap-2 md:flex-row">
      <Button variant="outline" onclick={() => (open = false)} disabled={isPending}
        >{m.common_actions_cancel()}</Button
      >
      <Button variant="destructive" onclick={handleLeave} disabled={isPending}>
        {#if isPending}
          <LoaderCircle class="size-4 animate-spin" />
          {m.common_status_please_wait()}
        {:else}
          {m.circles_leave_action()}
        {/if}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
