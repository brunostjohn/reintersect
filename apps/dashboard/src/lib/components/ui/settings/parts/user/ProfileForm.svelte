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
          standardErrorHandler("Failed to update profile", error);
        }

        server.catch(standardErrorHandlerFactory("Failed to update profile"));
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

  const handleCropped = async (url: string) => {
    const blob = await fetch(url).then((r) => r.blob());
    const file = new File([blob], "profile.png", { type: "image/png" });
    await imageUpdateMutation.mutateAsync(file);
  };

  const debouncedInput = useDebounce(() => form.submit(), 500);
</script>

<div class="flex flex-row items-center justify-start gap-4 pb-4 align-middle">
  {#key hasError}
    <div class="relative" {...testIdProps("profile-image-preview")}>
      <ImageCropper.Root
        src={wrapApollo(query?.user?.image)}
        onCropped={handleCropped}
        disabled={imageUpdateMutation.isPending && !hasError}
      >
        <ImageCropper.UploadTrigger>
          <ImageCropper.Preview />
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
  <p class="text-sm font-medium">Your profile picture</p>
</div>
<form use:enhance method="POST" class="max-w-sm space-y-4">
  <Form.Field {form} name="firstName">
    <Form.Control>
      {#snippet children({ props })}
        <Form.Label>First Name</Form.Label>
        <Input
          {...props}
          bind:value={$formData.firstName}
          oninput={debouncedInput}
          disabled={$delayed && !hasError}
        />
      {/snippet}
    </Form.Control>
    <Form.Description>This is your public display name.</Form.Description>
    <Form.FieldErrors />
  </Form.Field>
  <Form.Field {form} name="lastName">
    <Form.Control>
      {#snippet children({ props })}
        <Form.Label>Last Name</Form.Label>
        <Input
          {...props}
          bind:value={$formData.lastName}
          oninput={debouncedInput}
          disabled={$delayed && !hasError}
        />
      {/snippet}
    </Form.Control>
    <Form.Description>This is your public display name.</Form.Description>
    <Form.FieldErrors />
  </Form.Field>
</form>

{#if $delayed && !hasError}
  <div class="flex flex-row items-center justify-start gap-2 align-middle" transition:fade>
    <LoaderCircle class="animate-spin" />
    <p>Saving...</p>
  </div>
{/if}

{#if hasError}
  <div class="flex flex-row items-center justify-start gap-2 align-middle" transition:fade>
    <p class="text-sm font-semibold text-red-400">
      There was an error while saving your profile. Please try again.
    </p>
  </div>
{/if}
