<script lang="ts">
  import { superForm } from "sveltekit-superforms";
  import { zod } from "sveltekit-superforms/adapters";
  import { useDebounce } from "runed";
  import { Form, ImageCropper, Input } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { toast } from "svelte-sonner";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { fade } from "svelte/transition";
  import { workspaceFormSchema } from "./workspaceFormSchema";
  import { eden, queries } from "$lib/backendClient";
  import { dev } from "$app/environment";
  import { useQueryClient } from "@tanstack/svelte-query";

  const workspaceMutation = eden.organisation.patch.createMutation(undefined, {
    onError: (e) => {
      captureException(e);
      toast.error("Failed to update workspace", {
        description: dev ? e.message : "Please try again later.",
      });
    },
  });

  const queryClient = useQueryClient();
  const orgsQuery = eden.organisations.get.createQuery();
  const activeOrg = $derived($orgsQuery.data?.find((org) => org.active));
  const form = superForm(
    { image: undefined as File | undefined, name: activeOrg?.name },
    {
      validators: zod(workspaceFormSchema),
      SPA: true,
      resetForm: false,
      applyAction: false,
      invalidateAll: false,
      onUpdate: async ({ result: { type } }) => {
        if (type !== "success") return;

        await $workspaceMutation.mutateAsync({
          name: $formData.name,
          logo: $formData.image,
        });

        await queryClient.invalidateQueries({
          queryKey: queries.organisations.get.queryOptions().queryKey,
        });
        await queryClient.refetchQueries({
          queryKey: queries.organisations.get.queryOptions().queryKey,
        });

        toast.success("Workspace updated", {
          description: "Your workspace has been updated successfully.",
        });
      },
    }
  );
  const { form: formData, enhance, delayed } = form;

  const handleCropped = async (url: string) => {
    const blob = await fetch(url).then((r) => r.blob());
    const file = new File([blob], "profile.png", { type: "image/png" });
    $formData.image = file;

    form.submit();
  };

  const debouncedInput = useDebounce(() => form.submit(), 100);
</script>

<div class="flex flex-row items-center justify-start gap-4 align-middle">
  {#key $workspaceMutation.isError}
    <ImageCropper.Root
      src={activeOrg?.logoUrl ?? undefined}
      onCropped={handleCropped}
      disabled={$delayed}
    >
      <ImageCropper.UploadTrigger>
        <ImageCropper.Preview />
      </ImageCropper.UploadTrigger>
      <ImageCropper.Dialog>
        <ImageCropper.Cropper />
        <ImageCropper.Controls>
          <ImageCropper.Crop />
          <ImageCropper.Cancel />
        </ImageCropper.Controls>
      </ImageCropper.Dialog>
    </ImageCropper.Root>
  {/key}
  <p class="text-sm font-medium">Your workspace's picture</p>
</div>
<form use:enhance method="POST">
  <Form.Field {form} name="name">
    <Form.Control>
      {#snippet children({ props })}
        <Form.Label>Workspace Name</Form.Label>
        <Input
          {...props}
          bind:value={$formData.name}
          oninput={debouncedInput}
          disabled={$delayed}
        />
      {/snippet}
    </Form.Control>
  </Form.Field>
</form>
{#if $delayed && !$workspaceMutation.isError}
  <div class="flex flex-row items-center justify-start gap-2 align-middle" transition:fade>
    <LoaderCircle class="animate-spin" />
    <p>Saving...</p>
  </div>
{/if}

{#if $workspaceMutation.isError}
  <div class="flex flex-row items-center justify-start gap-2 align-middle" transition:fade>
    <p class="text-sm font-semibold text-red-400">
      There was an error while saving your workspace. Please try again.
    </p>
  </div>
{/if}
