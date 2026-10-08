<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import UploadIcon from "@lucide/svelte/icons/upload";
  import { m } from "@reintersect/copy/messages";
  import { Form, ImageCropper, Input } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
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
          standardErrorHandler(m.settings_workspace_profile_update_failed(), e);
        }

        server.catch(standardErrorHandlerFactory(m.settings_workspace_profile_update_failed()));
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

  const handleCropped = async (blob: Blob) => {
    await imageMutation.mutateAsync(new File([blob], "profile.png", { type: blob.type }));
  };

  const debouncedInput = useDebounce(() => form.submit(), 100);
</script>

<div class="space-y-6">
  <div class="flex items-center gap-4 py-1">
    {#key imageMutation.isError}
      <div class="relative">
        <ImageCropper.Root
          src={wrapApollo(thisOrg?.logo)}
          onCropped={handleCropped}
          maxOutputSize={512}
          disabled={$delayed}
        >
          <ImageCropper.UploadTrigger
            role="button"
            tabindex={$delayed ? -1 : 0}
            aria-disabled={$delayed}
            aria-label={m.settings_workspace_profile_picture_label()}
            class="relative block rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <ImageCropper.Preview class="size-16" />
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
    <p class="text-sm font-medium">{m.settings_workspace_profile_picture_label()}</p>
  </div>
  <form use:enhance method="POST" class="space-y-5">
    <Form.Field {form} name="name">
      <Form.Control>
        {#snippet children({ props })}
          <Form.Label>{m.settings_workspace_profile_name_label()}</Form.Label>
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
</div>
{#if $delayed}
  <div class="flex flex-row items-center justify-start gap-2 align-middle" transition:fade>
    <LoaderCircle class="animate-spin" />
    <p>{m.common_status_saving_three_dots()}</p>
  </div>
{/if}

{#if imageMutation.isError}
  <div class="flex flex-row items-center justify-start gap-2 align-middle" transition:fade>
    <p class="text-sm font-semibold text-destructive">
      {m.settings_workspace_profile_image_save_failed()}
    </p>
  </div>
{/if}
