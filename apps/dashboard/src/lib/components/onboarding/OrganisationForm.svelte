<script module lang="ts">
  import { InviteCodeInvalidError, WorkspaceAccessRequiredError } from "@reintersect/backend/client";
  import { m } from "@reintersect/copy/messages";
  import { Option, Schema } from "effect";

  type InviteCodeProblem = InviteCodeInvalidError["reason"] | "required";

  const InviteCodeFailure = Schema.TaggedStruct("EffectQueryFailure", {
    failure: Schema.Union(
      Schema.Struct(InviteCodeInvalidError.fields),
      Schema.Struct(WorkspaceAccessRequiredError.fields),
    ),
  });

  const INVITE_CODE_PROBLEM_COPY: Record<InviteCodeProblem, () => string> = {
    not_found: m.onboarding_workspace_invite_code_not_found,
    used_up: m.onboarding_workspace_invite_code_used_up,
    expired: m.onboarding_workspace_invite_code_expired,
    own_workspace: m.onboarding_workspace_invite_code_own_workspace,
    required: m.onboarding_workspace_invite_code_required,
  };

  const inviteCodeProblem = (error: unknown) =>
    Schema.decodeUnknownOption(InviteCodeFailure)(error).pipe(
      Option.map(({ failure }): InviteCodeProblem =>
        failure._tag === "InviteCodeInvalidError" ? failure.reason : "required",
      ),
    );
</script>

<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { cn, Form, ImageCropper, Input } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { effect as effectAdapter, effectClient } from "sveltekit-superforms/adapters";
  import { defaults, setError, superForm } from "sveltekit-superforms/client";
  import { auth } from "$lib/authClient";
  import { BrandHeader } from "$lib/components";
  import { forgetInviteCode, storedInviteCode } from "$lib/components/auth/inviteCode";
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

  let inviteCodeAsked = $state(false);
  const showInviteCode = $derived(
    inviteCodeAsked || (!connectInvite && authQuery.data?.workspaceAccess === false),
  );

  const createOrgMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["createOrg"],
      mutationFn: Effect.fnUntraced(function* ({ name, logo, inviteCode }: OrganisationForm) {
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
        if (inviteCode.trim()) payload.append("inviteCode", inviteCode);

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
        if (Option.isSome(inviteCodeProblem(e))) return;

        captureException(e);
        toast.error(m.onboarding_workspace_create_failed());
      },
    }),
  );
  const form = superForm(
    defaults(
      { inviteCode: storedInviteCode() },
      effectAdapter(OrganisationFormSchema.pipe(Schema.mutable)),
    ),
    {
      SPA: true,
      validators: effectClient(OrganisationFormSchema.pipe(Schema.mutable)),
      onUpdate: async ({ form: submitted, result: { type } }) => {
        if (type !== "success") return;

        const { name, logo, inviteCode } = submitted.data;
        const org = await createOrgMutation
          .mutateAsync({ name, logo, inviteCode: showInviteCode ? inviteCode : "" })
          .catch((error: unknown) => {
            const problem = inviteCodeProblem(error);

            if (Option.isNone(problem)) throw error;

            inviteCodeAsked = true;
            setError(submitted, "inviteCode", INVITE_CODE_PROBLEM_COPY[problem.value]());
            return undefined;
          });

        if (!org) return;

        await qc.invalidateQueries({ queryKey: ["authContext"] });
        await authQuery.refetch();
        window.localStorage.removeItem("reintersect::pendingInviteId");
        forgetInviteCode();

        await onCreated?.(org);
      },
    },
  );

  const { form: formData, enhance, submitting } = form;
  const missingInviteCode = $derived(showInviteCode && !$formData.inviteCode.trim());
  const createFailed = $derived(
    createOrgMutation.isError && Option.isNone(inviteCodeProblem(createOrgMutation.error)),
  );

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
        {#key createFailed}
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

      {#if showInviteCode}
        <Form.Field {form} name="inviteCode" class="mt-2 mb-2">
          <Form.Control>
            {#snippet children({ props })}
              <Form.Label>{m.onboarding_workspace_invite_code_label()}</Form.Label>
              <Input
                {...props}
                bind:value={$formData.inviteCode}
                disabled={$submitting || createOrgMutation.isPending}
                autocapitalize="characters"
                autocomplete="off"
                spellcheck="false"
                class="font-mono uppercase"
              />
            {/snippet}
          </Form.Control>
          <Form.Description>{m.onboarding_workspace_invite_code_description()}</Form.Description>
          <Form.FieldErrors />
        </Form.Field>
      {/if}

      <Form.Button
        class="mt-4 w-full bg-brand-600 text-white hover:bg-brand-700"
        disabled={$submitting ||
          createOrgMutation.isPending ||
          !$formData.name?.trim() ||
          missingInviteCode}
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
