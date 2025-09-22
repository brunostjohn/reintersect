<script lang="ts">
  import { Card, cn, Form, ImageCropper, Input } from "@reintersect/ui";
  import type { HTMLAttributes } from "svelte/elements";
  import { zod, zodClient } from "sveltekit-superforms/adapters";
  import { defaults, superForm } from "sveltekit-superforms/client";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { captureException } from "@sentry/sveltekit";
  import { toast } from "svelte-sonner";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { organisationFormSchema } from "./organisationFormSchema";
  import { eden } from "$lib/backendClient";
  import { auth } from "$lib/authClient";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useTitle } from "$lib/hooks";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    class?: string;
    renderInCard?: boolean;
    onDone?: () => void;
  }

  const { class: className, renderInCard = true, onDone = () => {}, ...props }: Props = $props();
  const qc = useQueryClient();
  const createOrgMutation = eden.workspace.post.createMutation(undefined, {
    onError: (e) => {
      captureException(e);
      toast.error("Failed to create workspace");
    },
  });
  const form = superForm(defaults(zod(organisationFormSchema)), {
    SPA: true,
    validators: zodClient(organisationFormSchema),
    onUpdate: async ({ form: { data }, result: { type } }) => {
      if (type !== "success") return;

      const org = await $createOrgMutation.mutateAsync({
        name: data.name,
        logo: data.logo,
      });

      await auth.organization.setActive({ organizationId: org.id });

      await qc.invalidateQueries({ queryKey: ["authContext"] });
      await qc.refetchQueries({ queryKey: ["authContext"] });

      if (renderInCard) {
        goto(resolve("/"));
        return;
      }

      onDone();
    },
  });

  const { form: formData, enhance, delayed } = form;

  const handleCropped = async (url: string) => {
    const blob = await fetch(url).then((r) => r.blob());
    const file = new File([blob], "profile.png", { type: "image/png" });
    $formData.logo = file;
  };

  useTitle((titleStore) => {
    titleStore.title = "Your workspace's details | Reintersect";
  });
</script>

{#if renderInCard}
  <div class={cn("flex min-w-96 flex-col gap-6", className)} {...props}>
    <Card.Root class="border-transparent">
      <Card.Header class="text-center">
        <Card.Title class="text-xl">Let's get your workspace set up.</Card.Title>
        <Card.Description>Provide a name and logo for your workspace.</Card.Description>
      </Card.Header>
      <Card.Content>
        {@render formSnippet()}
      </Card.Content>
    </Card.Root>
  </div>
{:else}
  {@render formSnippet()}
{/if}

{#snippet formSnippet()}
  <div
    class={cn("flex flex-row items-center justify-start gap-4 align-middle", {
      "mb-4": renderInCard,
      "mt-4": !renderInCard,
    })}
  >
    {#key $createOrgMutation.isError}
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
    <div class="flex flex-col gap-1 align-middle">
      <p class="text-sm font-medium">Your workspace's logo</p>
      <small class="text-muted-foreground m-0 p-0 text-xs leading-none">(optional)</small>
    </div>
  </div>
  <form method="POST" use:enhance>
    <Form.Field {form} name="name" class="mb-2">
      <Form.Control>
        {#snippet children({ props })}
          <Form.Label>Your workspace's name</Form.Label>
          <Input {...props} bind:value={$formData.name} disabled={$delayed} />
        {/snippet}
      </Form.Control>
    </Form.Field>

    <Form.Button
      class={cn("bg-brand-600 hover:bg-brand-700 w-full text-white", {
        "mt-8": renderInCard,
        "mt-4": !renderInCard,
      })}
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
{/snippet}
