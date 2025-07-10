<script lang="ts">
  import { Card, cn, Form, ImageCropper, Input } from "@reintersect/ui";
  import type { HTMLAttributes } from "svelte/elements";
  import { zod, zodClient } from "sveltekit-superforms/adapters";
  import { defaults, superForm } from "sveltekit-superforms/client";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { captureException } from "@sentry/sveltekit";
  import { youFormSchema } from "./youFormSchema";
  import { eden } from "$lib/backendClient";
  import { useSession } from "$lib/hooks";
  import { goto } from "$app/navigation";
  import { auth } from "$lib/authClient";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    class?: string;
  }

  const { class: className, ...props }: Props = $props();

  const session = useSession();
  const qc = useQueryClient();
  const youMutation = eden.onboarding.you.post.createMutation({
    onSuccess: async () => {
      await qc.cancelQueries({ queryKey: ["session"] });
      await qc.invalidateQueries({ queryKey: ["session"] });
      await qc.refetchQueries({ queryKey: ["session"] });
    },
    onError: async (e) => {
      captureException(e);
    },
  });

  const form = superForm(defaults(zod(youFormSchema)), {
    SPA: true,
    validators: zodClient(youFormSchema),
    onUpdate: async ({ form: { data }, result: { type } }) => {
      if (type !== "success") return;

      await $youMutation.mutateAsync({
        firstName: data.firstName,
        lastName: data.lastName,
        profilePic: data.profile,
      });
      await session.updateUser({ firstName: $formData.firstName, lastName: $formData.lastName });
      const { data: orgs, error } = await auth.organization.list();
      if (error) {
        captureException(error);
      }
      if (orgs?.length) {
        await goto("/");
      } else {
        await goto("/onboarding/organisation");
      }
    },
  });

  const { form: formData, enhance, delayed } = form;

  const handleCropped = async (url: string) => {
    const blob = await fetch(url).then((r) => r.blob());
    const file = new File([blob], "profile.png", { type: "image/png" });
    $formData.profile = file;
  };
</script>

<div class={cn("flex min-w-96 flex-col gap-6", className)} {...props}>
  <Card.Root class="border-transparent">
    <Card.Header class="text-center">
      <Card.Title class="text-xl">It's good to meet you.</Card.Title>
      <Card.Description
        >Tell us a bit about yourself so we can make sure you have a great experience.</Card.Description
      >
    </Card.Header>
    <Card.Content>
      <div class="mb-4 flex flex-row items-center justify-start gap-4 align-middle">
        {#key $youMutation.isError}
          <ImageCropper.Root onCropped={handleCropped} disabled={$delayed}>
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
      <form method="POST" use:enhance>
        <Form.Field {form} name="firstName" class="mb-2">
          <Form.Control>
            {#snippet children({ props })}
              <Form.Label>Your first name</Form.Label>
              <Input {...props} bind:value={$formData.firstName} disabled={$delayed} />
            {/snippet}
          </Form.Control>
        </Form.Field>

        <Form.Field {form} name="lastName">
          <Form.Control>
            {#snippet children({ props })}
              <Form.Label>Your last name</Form.Label>
              <Input {...props} bind:value={$formData.lastName} disabled={$delayed} />
            {/snippet}
          </Form.Control>
        </Form.Field>

        <Form.Button
          class="mt-8 w-full bg-brand-600 text-white hover:bg-brand-700"
          disabled={$delayed}
          type="submit"
        >
          {#if $delayed}
            <LoaderCircle class="size-4 animate-spin" /> Please wait...
          {:else}
            Continue
          {/if}
        </Form.Button>
      </form>
    </Card.Content>
  </Card.Root>
</div>
