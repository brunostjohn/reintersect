<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { mutators, queries } from "@reintersect/backend/zero";
  import { Button, Dialog } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { useCirclePermissions } from "$lib/hooks";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    slug: string;
    open: boolean;
  }

  let { slug, open = $bindable() }: Props = $props();

  const thisCircleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug }));
  const circlePermissions = useCirclePermissions(() => ({ slug }));

  const isOwner = $derived(circlePermissions.hasRole("owner"));
  let isPending = $state(false);

  const z = useZero();

  const handleLeave = async () => {
    try {
      if (!thisCircleQuery.current?.id) return;
      isPending = true;
      const { client, server } = z.mutate(
        mutators.teamMember.leave({ teamId: thisCircleQuery.current.id }),
      );

      await client;
      server.catch(standardErrorHandlerFactory("Failed to leave circle"));

      open = false;
      await goto(resolve("/"));
    } catch (e) {
      standardErrorHandler("Failed to leave circle", e);
    } finally {
      isPending = false;
    }
  };
</script>

<Dialog.Root bind:open>
  <Dialog.Content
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
      {#if !isPending}
        <Button variant="outline" onclick={() => (open = false)} disabled={isPending}>
          Cancel
        </Button>
      {/if}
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
