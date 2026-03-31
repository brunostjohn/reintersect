<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import UploadIcon from "@lucide/svelte/icons/upload";
  import { mutators } from "@reintersect/backend/zero";
  import { Form, ImageCropper, Input } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { useDebounce } from "runed";
  import { fade } from "svelte/transition";
  import { superForm } from "sveltekit-superforms";
  import { effectClient } from "sveltekit-superforms/adapters";
  import { WorkspaceFormSchema } from "$lib/components/ui/settings/parts/organisation/workspaceFormSchema";
  import { useZero } from "$lib/components/zero";
  import { APIClient, eq } from "$lib/effect";
  import { standardErrorHandler, standardErrorHandlerFactory, wrapApollo } from "$lib/utils";

  interface Props {
    thisOrg: NonNullable<QueryResultType<typeof queries.orgs.thisOrg>>;
  }
  const { thisOrg }: Props = $props();

  const z = useZero();
  const form = superForm(
    // this is fine bc we display this only after thats loaded and this form is used to mutate this
    // svelte-ignore state_referenced_locally
    { name: thisOrg.name ?? "" },
    {
      validators: effectClient(WorkspaceFormSchema),
      SPA: true,
      resetForm: false,
      applyAction: false,
      invalidateAll: false,
      onUpdate: async ({ result: { type } }) => {
        if (type !== "success") return;

        const { client, server } = z.mutate(
          mutators.org.update({
            name: $formData.name,
          }),
        );

        try {
          await client;
        } catch (e) {
          standardErrorHandler("Failed to update workspace", e);
        }

        server.catch(standardErrorHandlerFactory("Failed to update workspace"));
      },
    },
  );
  const { form: formData, enhance, delayed } = form;

  const imageMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["updateWorkspaceImage"],
      mutationFn: Effect.fnUntraced(function* (file: File) {
        const client = yield* APIClient;

        const payload = new FormData();
        payload.append("image", file);

        return yield* client.Workspaces.updateWorkspaceImage({
          payload,
          withResponse: true,
        });
      }),
    }),
  );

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
            <div class="absolute -bottom-2 -right-2 flex items-center rounded-full bg-muted p-2">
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
