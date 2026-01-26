<script lang="ts">
  import { superForm } from "sveltekit-superforms";
  import { zod } from "sveltekit-superforms/adapters";
  import { useDebounce } from "runed";
  import { Form, ImageCropper, Input } from "@reintersect/ui";
  import { useZero } from "$lib/components/zero";
  import { LoaderCircle, UploadIcon } from "@reintersect/ui/icons";
  import { fade } from "svelte/transition";
  import { workspaceFormSchema } from "./workspaceFormSchema";
  import { edenRaw } from "$lib/backendClient";
  import { mutators } from "@reintersect/backend/zeroSchema";
  import { queries } from "@reintersect/backend/zeroSchema";
  import { standardErrorHandler, standardErrorHandlerFactory, wrapApollo } from "$lib/utils";
  import { createMutation } from "@tanstack/svelte-query";
  import type { QueryResultType } from "@rocicorp/zero";

  interface Props {
    thisOrg: NonNullable<QueryResultType<typeof queries.orgs.thisOrg>>;
  }
  const { thisOrg }: Props = $props();

  const z = useZero();
  const form = superForm(
    { name: thisOrg.name },
    {
      validators: zod(workspaceFormSchema),
      SPA: true,
      resetForm: false,
      applyAction: false,
      invalidateAll: false,
      onUpdate: async ({ result: { type } }) => {
        if (type !== "success") return;

        const { client, server } = z.mutate(
          mutators.org.update({
            name: $formData.name,
          })
        );

        try {
          await client;
        } catch (e) {
          standardErrorHandler("Failed to update workspace", e);
        }

        server.catch(standardErrorHandlerFactory("Failed to update workspace"));
      },
    }
  );
  const { form: formData, enhance, delayed } = form;

  const imageMutation = createMutation(() => ({
    mutationFn: async (file: File) => {
      const { data, error } = await edenRaw.workspace.image.patch(
        {
          image: file,
        },
        {
          headers: {
            transformed: true,
          },
        }
      );
      if (error)
        throw error instanceof Error
          ? error
          : new Error("Failed to update workspace image", { cause: error });
      return data;
    },
  }));

  const handleCropped = async (url: string) => {
    const blob = await fetch(url).then((r) => r.blob());
    const file = new File([blob], "profile.png", { type: "image/png" });

    await imageMutation.mutateAsync(file);
  };

  const debouncedInput = useDebounce(() => form.submit(), 100);
</script>

<div class="flex flex-row items-center justify-start gap-4 pb-4 align-middle">
  {#key imageMutation.isError}
    <div class="relative">
      <ImageCropper.Root
        src={wrapApollo(thisOrg?.logo)}
        onCropped={handleCropped}
        disabled={$delayed}
      >
        <ImageCropper.UploadTrigger>
          <ImageCropper.Preview />
          {#if thisOrg?.logo}
            <div class="bg-muted absolute -bottom-2 -right-2 flex items-center rounded-full p-2">
              <UploadIcon class="size-4" />
            </div>
          {/if}
        </ImageCropper.UploadTrigger>
        <ImageCropper.Dialog>
          <ImageCropper.Cropper />
          <ImageCropper.Controls>
            <ImageCropper.Crop />
            <ImageCropper.Cancel />
          </ImageCropper.Controls>
        </ImageCropper.Dialog>
      </ImageCropper.Root>
    </div>
  {/key}
  <p class="text-sm font-medium">Your workspace's picture</p>
</div>
<form use:enhance method="POST" class="max-w-sm space-y-4">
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
{#if $delayed}
  <div class="flex flex-row items-center justify-start gap-2 align-middle" transition:fade>
    <LoaderCircle class="animate-spin" />
    <p>Saving...</p>
  </div>
{/if}

{#if imageMutation.isError}
  <div class="flex flex-row items-center justify-start gap-2 align-middle" transition:fade>
    <p class="text-sm font-semibold text-red-400">
      There was an error while saving your workspace. Please try again.
    </p>
  </div>
{/if}
