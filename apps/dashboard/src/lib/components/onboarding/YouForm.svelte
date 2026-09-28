<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { cn, Form, ImageCropper, Input } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { Effect, Schema } from "effect";
  import { onMount } from "svelte";
  import { effect, effectClient } from "sveltekit-superforms/adapters";
  import { defaults, superForm } from "sveltekit-superforms/client";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { getOnboardingFlowId } from "$lib/analytics/onboardingFlow";
  import { auth } from "$lib/authClient";
  import { createAuthQuery } from "$lib/components/authQuery";
  import { type YouForm, YouFormSchema } from "$lib/components/onboarding/youFormSchema";
  import { APIClient, eq, WorkspaceRPCClient } from "$lib/effect";
  import { useTitle } from "$lib/hooks";
  import { createLogoutMutation } from "$lib/logout";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    class?: string;
    firstName?: string;
    lastName?: string;
  }

  let {
    class: className,
    firstName = $bindable(""),
    lastName = $bindable(""),
    ...props
  }: Props = $props();

  const qc = useQueryClient();
  const logoutMutation = createLogoutMutation();

  const youMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["onboarding", "you"],
      mutationFn: Effect.fnUntraced(function* (data: YouForm) {
        const client = yield* APIClient;

        const payload = new FormData();
        const onboardingFlowId = getOnboardingFlowId();
        if (onboardingFlowId) payload.append("onboardingFlowId", onboardingFlowId);

        if (data.firstName) payload.append("firstName", data.firstName);
        if (data.lastName) payload.append("lastName", data.lastName);
        if (data.image) payload.append("image", data.image);

        return yield* client.Onboarding.onboardingYou({ payload });
      }),
      onSuccess: async () => {
        await qc.invalidateQueries({ queryKey: ["authContext"] });
        await qc.refetchQueries({ queryKey: ["authContext"] });
      },
      onError: (e) => {
        captureException(e);
      },
    }),
  );

  const authQuery = createAuthQuery();

  const getInviteMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["invite"],
      mutationFn: Effect.fnUntraced(function* (id: string) {
        const client = yield* WorkspaceRPCClient;

        return yield* client.WorkspaceGetInvite({ id });
      }),
      onError: (e) => {
        captureException(e);
      },
    }),
  );

  type JoinableOrganisations = readonly { readonly id: string }[] | null;

  const activateJoinedWorkspace = async (orgs?: JoinableOrganisations) => {
    const joined = orgs?.length === 1 ? orgs[0] : undefined;
    if (!joined || authQuery.data?.session?.activeOrganizationId) return;

    const { error } = await auth.organization.setActive({ organizationId: joined.id });
    if (error) captureException(error);
  };

  const bye = async (orgs?: JoinableOrganisations) => {
    await activateJoinedWorkspace(orgs);
    await qc.invalidateQueries({ queryKey: ["authContext"] });
    await authQuery.refetch();

    if (orgs?.length) {
      await goto(resolve("/onboarding/plan"));
      return;
    }

    await goto(resolve("/onboarding/workspace"));
  };

  const form = superForm(defaults(effect(YouFormSchema.pipe(Schema.mutable))), {
    SPA: true,
    validators: effectClient(YouFormSchema.pipe(Schema.mutable)),
    onUpdate: async ({ form: { data }, result: { type } }) => {
      if (type !== "success") return;

      await youMutation.mutateAsync({
        firstName: data.firstName,
        lastName: data.lastName,
        image: data.image,
      });

      const { data: orgs, error } = await auth.organization.list();
      if (error) {
        captureException(error);
        await bye(orgs);
      }

      const inviteId = localStorage.getItem("reintersect::pendingInviteId");
      if (!inviteId) {
        await bye(orgs);
        return;
      }

      try {
        const invitation = await getInviteMutation.mutateAsync(inviteId);

        if (invitation) {
          await goto(resolve("/onboarding/join-workspace"), {
            state: {
              inviteId,
            },
          });
          return;
        }
      } catch {
      } finally {
        await bye(orgs);
      }
    },
  });

  const { form: formData, enhance, submitting } = form;

  onMount(() =>
    formData.subscribe((data) => {
      ({ firstName, lastName } = data);
    }),
  );

  const handleCropped = (blob: Blob) => {
    $formData.image = new File([blob], "profile.png", { type: blob.type });
  };

  useTitle((titleStore) => {
    titleStore.title = m.onboarding_you_page_title();
  });
</script>

<div {...props} class={cn("flex flex-col gap-6", className)}>
  <form method="POST" use:enhance class="w-full">
    <fieldset class="m-0 flex min-w-0 flex-col border-0 p-0" disabled={logoutMutation.isPending}>
      <div class="mb-4 flex flex-row items-center justify-start gap-4 align-middle">
        {#key youMutation.isError}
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
          <p class="text-sm font-medium">{m.common_forms_profile_picture()}</p>
          <small class="m-0 p-0 text-xs leading-none text-muted-foreground">
            {m.onboarding_you_picture_hint()}
          </small>
        </div>
      </div>

      <Form.Field {form} name="firstName" class="mb-2">
        <Form.Control>
          {#snippet children({ props })}
            <Form.Label class="data-[fs-error]:text-destructive"
              >{m.onboarding_you_first_name_label()}</Form.Label
            >
            <Input
              {...props}
              autocomplete="given-name"
              bind:value={$formData.firstName}
              disabled={$submitting}
            />
          {/snippet}
        </Form.Control>
        <Form.FieldErrors />
      </Form.Field>

      <Form.Field {form} name="lastName">
        <Form.Control>
          {#snippet children({ props })}
            <Form.Label class="data-[fs-error]:text-destructive"
              >{m.onboarding_you_last_name_label()}</Form.Label
            >
            <Input
              {...props}
              autocomplete="family-name"
              bind:value={$formData.lastName}
              disabled={$submitting}
            />
          {/snippet}
        </Form.Control>
        <Form.FieldErrors />
      </Form.Field>

      <Form.Button
        class="mt-4 w-full bg-brand-600 text-white hover:bg-brand-700"
        disabled={$submitting || !$formData.firstName?.trim() || !$formData.lastName?.trim()}
        type="submit"
      >
        {#if $submitting}
          <LoaderCircle class="size-4 animate-spin" />
          {m.common_status_saving()}
        {:else}
          {m.common_actions_continue()}
        {/if}
      </Form.Button>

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
            {m.onboarding_use_different_account()}
          {/if}
        </button>
      </div>
    </fieldset>
  </form>
</div>
