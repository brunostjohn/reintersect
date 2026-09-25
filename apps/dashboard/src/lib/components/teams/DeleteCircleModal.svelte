<script lang="ts">
  import type { ButtonProps } from "@reintersect/ui";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, Button, buttonVariants, Input } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useZeroMutation } from "$lib/components/zero";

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
    triggerLabel = m.circles_delete_trigger(),
    triggerVariant = "destructive",
    triggerClass,
  }: Props = $props();

  let open = $state(false);
  let confirmationName = $state("");

  const confirmationMatches = $derived(confirmationName === name);
  const deleteCircleMutation = useZeroMutation(() => ({
    errorMessage: m.circles_delete_failed(),
    mutator: mutators.team.delete,
    onSuccess: async () => {
      open = false;
      onSuccess?.();
      await goto(resolve("/"));
    },
  }));

  const deleteCircle = () => {
    if (!confirmationMatches || deleteCircleMutation.isPending) return;
    void deleteCircleMutation.mutate({ slug });
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) return;

    confirmationName = "";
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
      <AlertDialog.Title>{m.common_feedback_are_you_absolutely_sure()}</AlertDialog.Title>
      <AlertDialog.Description>
        {m.circles_delete_description()}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <div class="space-y-2 py-2">
      <p class="text-sm text-muted-foreground">
        {m.circles_delete_confirm_prefix()}
        <span class="font-medium text-foreground">{name}</span>
        {m.circles_delete_confirm_suffix()}
      </p>
      <Input
        id="delete-circle-confirmation"
        aria-label={m.circles_delete_confirm_input_label()}
        bind:value={confirmationName}
        autocomplete="off"
        spellcheck={false}
        disabled={deleteCircleMutation.isPending}
      />
    </div>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={deleteCircleMutation.isPending}
        >{m.common_actions_cancel()}</AlertDialog.Cancel
      >
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={deleteCircleMutation.isPending || !confirmationMatches}
        onclick={deleteCircle}
      >
        {#if deleteCircleMutation.isPending}
          <LoaderCircle class="size-4 animate-spin" />
          {m.common_status_please_wait()}
        {:else}
          {m.circles_delete_action({ name })}
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
