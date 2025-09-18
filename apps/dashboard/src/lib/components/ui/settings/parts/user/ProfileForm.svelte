<script lang="ts">
  import { Form, Input, ImageCropper } from "@reintersect/ui";
  import { superForm } from "sveltekit-superforms";
  import { zodClient } from "sveltekit-superforms/adapters";
  import { useDebounce } from "runed";
  import { LoaderCircle, UploadIcon } from "@reintersect/ui/icons";
  import { fade } from "svelte/transition";
  import { useSession } from "$lib/hooks";
  import { profileFormSchema } from "./profileFormSchema";
  import { useZero } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";
  import { edenRaw } from "$lib/backendClient";
  import { createMutation } from "@tanstack/svelte-query";

  const session = useSession();
  const { user } = $derived(session);
  const z = useZero();

  let hasError = $state(false);

  const form = superForm(
    {
      firstName: $session?.data?.user?.firstName,
      lastName: $session?.data?.user?.lastName,
      email: $session?.data?.user?.email,
      subtitle: $session.data?.member?.subtitle,
    },
    {
      validators: zodClient(profileFormSchema),
      SPA: true,
      resetForm: false,
      applyAction: false,
      invalidateAll: false,
      onUpdate: async ({ result: { type } }) => {
        if (type !== "success") return;

        hasError = false;

        const { client, server } = z.current.mutate.member.updateProfile({
          firstName: $formData.firstName ?? "",
          lastName: $formData.lastName ?? "",
          subtitle: $formData.subtitle ?? "",
        });

        try {
          await client;
        } catch (error) {
          hasError = true;
          standardErrorHandler("Failed to update profile", error);
        }

        server.catch(standardErrorHandlerFactory("Failed to update profile"));

        await session.updateUser({
          firstName: $formData.firstName,
          lastName: $formData.lastName,
        });
      },
    }
  );
  const { form: formData, enhance, delayed } = form;

  const imageUpdateMutation = createMutation({
    mutationFn: async (file: File) => {
      const { data, error } = await edenRaw.member.me.image.patch({
        image: file,
      });

      if (error) {
        throw new Error("Failed to update profile image", { cause: error });
      }

      return data;
    },
  });

  const handleCropped = async (url: string) => {
    const blob = await fetch(url).then((r) => r.blob());
    const file = new File([blob], "profile.png", { type: "image/png" });
    const { resolvedImage } = await $imageUpdateMutation.mutateAsync(file);

    if (resolvedImage) {
      session.updateUser({
        image: resolvedImage,
      });
    }
  };

  const debouncedInput = useDebounce(() => form.submit(), 1000);
</script>

<div class="flex flex-row items-center justify-start gap-4 pb-4 align-middle">
  {#key hasError}
    <div class="relative">
      <ImageCropper.Root
        src={user?.image ?? undefined}
        onCropped={handleCropped}
        disabled={$imageUpdateMutation.isPending && !hasError}
      >
        <ImageCropper.UploadTrigger>
          <ImageCropper.Preview />
          {#if user?.image}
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
