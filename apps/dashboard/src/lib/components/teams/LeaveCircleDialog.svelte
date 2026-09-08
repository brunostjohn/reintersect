<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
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
      server.catch(standardErrorHandlerFactory("Failed to leave circle"));
      await client;

      open = false;
      await goto(resolve("/"));
    } catch (e) {
      isPending = false;
      standardErrorHandler("Failed to leave circle", e);
    }
  };
</script>

<Dialog.Root bind:open>
  <Dialog.Content
    onClosed={() => (isPending = false)}
    escapeKeydownBehavior={isPending ? "ignore" : "close"}
    interactOutsideBehavior={isPending ? "ignore" : "close"}
  >
    <Dialog.Title>Leave this circle?</Dialog.Title>
    <Dialog.Description>
      {#if isOwner}
        Ownership will be transferred to the next admin or oldest member. If you are the only
        member, the circle will be deleted.
      {:else}
        You will no longer see posts or messages from this circle. You will need to be re-invited to
        rejoin.
      {/if}
    </Dialog.Description>
    <Dialog.Footer class="mt-4 flex flex-col gap-2 md:flex-row">
      <Button variant="outline" onclick={() => (open = false)} disabled={isPending}>Cancel</Button>
      <Button variant="destructive" onclick={handleLeave} disabled={isPending}>
        {#if isPending}
          <LoaderCircle class="size-4 animate-spin" />
          Please wait...
        {:else}
          Leave Circle
        {/if}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
