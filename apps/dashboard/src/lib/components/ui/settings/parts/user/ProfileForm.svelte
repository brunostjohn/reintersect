<script lang="ts">
  import { Form, Input, ImageCropper } from "@reintersect/ui";
  import { superForm } from "sveltekit-superforms";
  import { zodClient } from "sveltekit-superforms/adapters";
  import { useDebounce } from "runed";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { fade } from "svelte/transition";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { captureException } from "@sentry/sveltekit";
  import { useSession } from "$lib/hooks";
  import { profileFormSchema } from "./profileFormSchema";
  import { eden } from "$lib/backendClient";
  import { toast } from "svelte-sonner";

  const session = useSession();
  const { user, member } = $derived(session);

  const qc = useQueryClient();
  const memberMutation = eden.member.me.patch.createMutation();

  const form = superForm(
    {
      firstName: session?.user?.firstName,
      lastName: session?.user?.lastName,
      email: session?.user?.email,
      subtitle: $session.data?.member?.subtitle,
      image: undefined as File | undefined,
    },
    {
      validators: zodClient(profileFormSchema),
      SPA: true,
      resetForm: false,
      applyAction: false,
      invalidateAll: false,
      onUpdate: async ({ result: { type } }) => {
        if (type !== "success") return;

        await $memberMutation.mutateAsync({
          firstName: $formData.firstName ?? undefined,
          lastName: $formData.lastName ?? undefined,
          image: $formData.image ?? undefined,
        });
        await session.updateUser({
          firstName: $formData.firstName ?? undefined,
          lastName: $formData.lastName ?? undefined,
        });

        await qc.cancelQueries({ queryKey: ["session"] });
        await qc.invalidateQueries({ queryKey: ["session"] });
        await qc.refetchQueries({ queryKey: ["session"] });

        toast.success("Profile updated", {
          description: "Your profile has been updated successfully.",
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

  const debouncedInput = useDebounce(() => form.submit(), 300);
</script>

<div class="flex flex-row items-center justify-start gap-4 align-middle">
  {#key $memberMutation.isError}
    <ImageCropper.Root
      src={user?.image ?? undefined}
      onCropped={handleCropped}
      disabled={$delayed && !$memberMutation.isError}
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
  <p class="text-sm font-medium">Your profile picture</p>
</div>
<form use:enhance method="POST">
  <Form.Field {form} name="firstName">
    <Form.Control>
      {#snippet children({ props })}
        <Form.Label>First Name</Form.Label>
        <Input
          {...props}
          bind:value={$formData.firstName}
          oninput={debouncedInput}
          disabled={$delayed && !$memberMutation.isError}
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
          disabled={$delayed && !$memberMutation.isError}
        />
      {/snippet}
    </Form.Control>
    <Form.Description>This is your public display name.</Form.Description>
    <Form.FieldErrors />
  </Form.Field>
</form>

{#if $delayed && !$memberMutation.isError}
  <div class="flex flex-row items-center justify-start gap-2 align-middle" transition:fade>
    <LoaderCircle class="animate-spin" />
    <p>Saving...</p>
  </div>
{/if}

{#if $memberMutation.isError}
  <div class="flex flex-row items-center justify-start gap-2 align-middle" transition:fade>
    <p class="text-sm font-semibold text-red-400">
      There was an error while saving your profile. Please try again.
    </p>
  </div>
{/if}
