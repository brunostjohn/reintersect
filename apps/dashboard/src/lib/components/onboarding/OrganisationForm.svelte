<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { cn, Form, ImageCropper, Input } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { Effect, Schema } from "effect";
  import { toast } from "svelte-sonner";
  import { effect as effectAdapter, effectClient } from "sveltekit-superforms/adapters";
  import { defaults, superForm } from "sveltekit-superforms/client";
  import { auth } from "$lib/authClient";
  import { BrandHeader } from "$lib/components";
  import { createAuthQuery } from "$lib/components/authQuery";
  import { APIClient, eq } from "$lib/effect";
  import { BetterAuthClientError } from "$lib/effect/errors";
  import { useTitle } from "$lib/hooks";
  import { createLogoutMutation } from "$lib/logout";
  import { type OrganisationForm, OrganisationFormSchema } from "./organisationFormSchema";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    class?: string;
    renderInCard?: boolean;
    hideHeader?: boolean;
    connectInvite?: string;
    onCreated?: (org: { id: string; name: string }) => void | Promise<void>;
  }

  const {
    class: className,
    renderInCard = true,
    hideHeader = false,
    connectInvite,
    onCreated,
    ...props
  }: Props = $props();

  const qc = useQueryClient();
  const authQuery = createAuthQuery();
  const logoutMutation = createLogoutMutation();

  const createOrgMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["createOrg"],
      mutationFn: Effect.fnUntraced(function* ({ name, logo }: OrganisationForm) {
        const client = yield* APIClient;

        if (connectInvite) {
          yield* client.ConnectInviteClaim.claimConnectInvite({
            path: { token: connectInvite },
          }).pipe(
            Effect.catchTags({
              ConnectInviteInvalidError: () => Effect.void,
              DbError: () => Effect.void,
              RateLimitError: () => Effect.void,
              ServiceUnavailable: () => Effect.void,
            }),
          );
        }

        const payload = new FormData();
        if (name) payload.append("name", name);
        if (logo) payload.append("logo", logo);

        const [org] = yield* client.Workspaces.createWorkspace({
          payload,
          withResponse: true,
        });

        yield* Effect.tryPromise({
          try: async () =>
            await auth.organization.setActive({
              organizationId: org.id,
              fetchOptions: { throw: true },
            }),
          catch: (error) =>
            new BetterAuthClientError({
              message: "Failed to set active organization",
              cause: error,
            }),
        });

        return org;
      }),
      onError: (e) => {
        captureException(e);
        toast.error(m.onboarding_workspace_create_failed());
      },
    }),
  );
  const form = superForm(defaults(effectAdapter(OrganisationFormSchema.pipe(Schema.mutable))), {
    SPA: true,
    validators: effectClient(OrganisationFormSchema.pipe(Schema.mutable)),
    onUpdate: async ({ form: { data }, result: { type } }) => {
      if (type !== "success") return;

      const org = await createOrgMutation.mutateAsync({
        name: data.name,
        logo: data.logo,
      });

      await qc.invalidateQueries({ queryKey: ["authContext"] });
      await authQuery.refetch();
      window.localStorage.removeItem("reintersect::pendingInviteId");

      await onCreated?.(org);
    },
  });

  const { form: formData, enhance, submitting } = form;

  const handleCropped = (blob: Blob) => {
    $formData.logo = new File([blob], "profile.png", { type: blob.type });
  };

  useTitle((titleStore) => {
    titleStore.title = m.onboarding_workspace_page_title();
  });
</script>

{#snippet formSnippet()}
  <form
    method="POST"
    autocomplete="off"
    use:enhance
    class={renderInCard ? "w-full" : ""}
  >
    <fieldset class="m-0 flex min-w-0 flex-col border-0 p-0" disabled={logoutMutation.isPending}>
      {#if renderInCard && !hideHeader}
        <BrandHeader class="mb-8" description={m.onboarding_workspace_form_description()} />
      {/if}
      <div class="mb-4 flex flex-row items-center justify-start gap-4 align-middle">
        {#key createOrgMutation.isError}
          <ImageCropper.Root onCropped={handleCropped} maxOutputSize={512} disabled={$submitting}>
            <ImageCropper.UploadTrigger> <ImageCropper.Preview /> </ImageCropper.UploadTrigger>
            <ImageCropper.Dialog>
              <ImageCropper.Cropper />
              <ImageCropper.Controls>
                <ImageCropper.Crop />
                <ImageCropper.Cancel />
              </ImageCropper.Controls>
            </ImageCropper.Dialog>
          </ImageCropper.Root>
        {/key}
        <div>
          <p class="text-sm font-medium">{m.onboarding_workspace_picture_label()}</p>
          <small class="m-0 p-0 text-xs leading-none text-muted-foreground">
            {m.onboarding_workspace_picture_hint()}
          </small>
        </div>
      </div>

      <Form.Field {form} name="name" class="mb-2">
        <Form.Control>
          {#snippet children(_inputControl)}
            <Form.Label>{m.onboarding_workspace_name_label()}</Form.Label>
            <Input
              {..._inputControl.props}
              bind:value={$formData.name}
              disabled={$submitting || createOrgMutation.isPending}
              autocomplete="off"
            />
          {/snippet}
        </Form.Control>
        <Form.FieldErrors />
      </Form.Field>

      <Form.Button
        class="mt-4 w-full bg-brand-600 text-white hover:bg-brand-700"
        disabled={$submitting || createOrgMutation.isPending || !$formData.name?.trim()}
        type="submit"
      >
        {#if $submitting || createOrgMutation.isPending}
          <LoaderCircle class="size-4 animate-spin" />
          {m.common_status_please_wait()}
        {:else}
          {m.common_actions_continue()}
        {/if}
      </Form.Button>

      {#if renderInCard}
        <div class="flex flex-row items-center justify-center gap-2 text-sm text-muted-foreground">
          <button
            type="button"
            class="m-2 flex flex-row items-center justify-center gap-2 rounded-md p-1 hover:bg-accent"
            onclick={() => logoutMutation.mutate()}
            disabled={logoutMutation.isPending}
          >
            {#if logoutMutation.isPending}
              <LoaderCircle class="size-4 animate-spin" />
              {m.common_status_signing_out()}
            {:else}
              <ArrowLeftIcon class="size-4" />
              {m.onboarding_workspace_not_you({ email: authQuery.data?.user?.email ?? "" })}
            {/if}
          </button>
        </div>
      {/if}
    </fieldset>
  </form>
{/snippet}

{#if renderInCard}
  {@render formSnippet()}
{:else}
  <div {...props} class={cn("flex flex-col gap-6", className)}>
    {@render formSnippet()}
  </div>
{/if}
