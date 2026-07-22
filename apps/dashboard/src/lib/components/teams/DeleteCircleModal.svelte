<script lang="ts">
  import type { ButtonProps } from "@reintersect/ui";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { AlertDialog, Button, buttonVariants, Input, Label } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useZero } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    name: string;
    slug: string;
    onSuccess?: () => void;
    triggerLabel?: string;
    triggerVariant?: ButtonProps["variant"];
    triggerClass?: string;
  }

  const {
    name,
    slug,
    onSuccess,
    triggerLabel = "Delete Circle",
    triggerVariant = "destructive",
    triggerClass,
  }: Props = $props();

  let open = $state(false);
  let isPending = $state(false);
  let confirmationName = $state("");

  const confirmationMatches = $derived(confirmationName === name);

  const z = useZero();

  const deleteCircle = async () => {
    if (!confirmationMatches || isPending) {
      return;
    }

    isPending = true;

    const { client, server } = z.mutate(mutators.team.delete({ slug }));
    server.catch(standardErrorHandlerFactory("Failed to delete circle"));

    try {
      await client;
    } catch (error) {
      standardErrorHandler("Failed to delete circle", error);
    }
    isPending = false;

    open = false;
    onSuccess?.();
    await goto(resolve("/"));
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      confirmationName = "";
    }
  };
</script>

<AlertDialog.Root bind:open onOpenChange={handleOpenChange}>
  <AlertDialog.Trigger>
    {#snippet child({ props })}
      <Button {...props} variant={triggerVariant} class={triggerClass}>{triggerLabel}</Button>
    {/snippet}
  </AlertDialog.Trigger>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Are you absolutely sure?</AlertDialog.Title>
      <AlertDialog.Description>
        This action cannot be undone. This will permanently delete the circle and remove all data
        associated with it. This includes all posts, comments, and other data. We cannot recover
        this data once it is deleted.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <div class="space-y-2 py-2">
      <p class="text-sm text-muted-foreground">
        To confirm, type <span class="font-medium text-foreground">{name}</span> below.
      </p>
      <Label for="delete-circle-confirmation">Circle name</Label>
      <Input
        id="delete-circle-confirmation"
        bind:value={confirmationName}
        autocomplete="off"
        spellcheck={false}
        disabled={isPending}
      />
    </div>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={isPending}>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={isPending || !confirmationMatches}
        onclick={deleteCircle}
      >
        {#if isPending}
          <LoaderCircle class="size-4 animate-spin" />
          Please wait...
        {:else}
          Delete {name}
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
