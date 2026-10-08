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
  import { ProfileFormSchema } from "$lib/components/ui/settings/parts/user/profileFormSchema";
  import { useZero } from "$lib/components/zero";
  import { APIClient, eq } from "$lib/effect";
  import {
    standardErrorHandler,
    standardErrorHandlerFactory,
    testIdProps,
    wrapApollo,
  } from "$lib/utils";

  interface Props {
    query: QueryResultType<typeof queries.people.meMember>;
  }

  const { query }: Props = $props();

  const z = useZero();

  let hasError = $state(false);

  const form = superForm(
    // all of these are fine bc we display this only after thats loaded and this form is used to mutate this
    // svelte-ignore state_referenced_locally
    {
      firstName: query?.user?.firstName,
      lastName: query?.user?.lastName,
      email: query?.user?.email,
    },
    {
      validators: effectClient(ProfileFormSchema),
      SPA: true,
      resetForm: false,
      applyAction: false,
      invalidateAll: false,
      onUpdate: async ({ result: { type } }) => {
        if (type !== "success") return;

        hasError = false;

        const { client, server } = z.mutate(
          mutators.member.updateProfile({
            firstName: $formData.firstName ?? "",
            lastName: $formData.lastName ?? "",
          }),
        );

        try {
          await client;
        } catch (error) {
          hasError = true;
          standardErrorHandler(m.settings_user_profile_update_failed(), error);
        }

        server.catch(standardErrorHandlerFactory(m.settings_user_profile_update_failed()));
      },
    },
  );
  const { form: formData, enhance, delayed } = form;

  const imageUpdateMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (file: File) {
        const client = yield* APIClient;

        const payload = new FormData();
        payload.append("image", file);

        return yield* client.Members.updateMemberImage({
          payload,
          withResponse: true,
        });
      }),
    }),
  );

  const handleCropped = async (blob: Blob) => {
    await imageUpdateMutation.mutateAsync(new File([blob], "profile.png", { type: blob.type }));
  };

  const debouncedInput = useDebounce(() => form.submit(), 500);
</script>

<div class="space-y-6">
  <div class="flex items-center gap-4 py-1">
    {#key hasError}
      <div class="relative" {...testIdProps("profile-image-preview")}>
        <ImageCropper.Root
          src={wrapApollo(query?.user?.image)}
          onCropped={handleCropped}
          maxOutputSize={512}
          disabled={imageUpdateMutation.isPending && !hasError}
        >
          <ImageCropper.UploadTrigger
            role="button"
            tabindex={imageUpdateMutation.isPending && !hasError ? -1 : 0}
            aria-disabled={imageUpdateMutation.isPending && !hasError}
            aria-label={m.common_forms_profile_picture()}
            class="relative block rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <ImageCropper.Preview class="size-16" />
            {#if query?.user?.image}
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
    <p class="text-sm font-medium">{m.common_forms_profile_picture()}</p>
  </div>
  <form use:enhance method="POST" class="space-y-5">
    <Form.Field {form} name="firstName">
      <Form.Control>
        {#snippet children({ props })}
          <Form.Label>{m.settings_user_profile_first_name()}</Form.Label>
          <Input
            {...props}
            bind:value={$formData.firstName}
            oninput={debouncedInput}
            disabled={$delayed && !hasError}
          />
        {/snippet}
      </Form.Control>
      <Form.FieldErrors />
    </Form.Field>
    <Form.Field {form} name="lastName">
      <Form.Control>
        {#snippet children({ props })}
          <Form.Label>{m.settings_user_profile_last_name()}</Form.Label>
          <Input
            {...props}
            bind:value={$formData.lastName}
            oninput={debouncedInput}
            disabled={$delayed && !hasError}
          />
        {/snippet}
      </Form.Control>
      <Form.Description>{m.settings_user_profile_display_name_description()}</Form.Description>
      <Form.FieldErrors />
    </Form.Field>
  </form>
</div>

{#if $delayed && !hasError}
  <div class="flex flex-row items-center justify-start gap-2 align-middle" transition:fade>
    <LoaderCircle class="animate-spin" />
    <p>{m.common_status_saving_three_dots()}</p>
  </div>
{/if}

{#if hasError}
  <div class="flex flex-row items-center justify-start gap-2 align-middle" transition:fade>
    <p class="text-sm font-semibold text-destructive">
      {m.settings_user_profile_save_error()}
    </p>
  </div>
{/if}
