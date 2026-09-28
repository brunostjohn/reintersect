<script lang="ts">
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Form, Input, Label } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { createQuery } from "@tanstack/svelte-query";
  import { Effect, Schema } from "effect";
  import { toast } from "svelte-sonner";
  import { defaults, superForm } from "sveltekit-superforms";
  import { effect, effectClient } from "sveltekit-superforms/adapters";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { auth } from "$lib/authClient";
  import { BrandHeader, OrgAvatarWrapper } from "$lib/components";
  import { stashGoogleSignInContext } from "$lib/components/auth/googleSignIn";
  import { LoginFormSchema } from "$lib/components/auth/loginFormSchema";
  import { Google } from "$lib/components/icons";
  import { APIClient, eq } from "$lib/effect";
  import { useIsDesktop, useTitle } from "$lib/hooks";
  import { isStandaloneIos } from "$lib/product";
  import { dev, wrapApollo } from "$lib/utils";

  interface Props {
    class?: string;
    overrideDescription?: string;
    inviteId?: string;
    email?: string;
    continueTo?: string;
  }

  const {
    class: className,
    overrideDescription,
    inviteId,
    email,
    continueTo,
    ...props
  }: Props = $props();

  // svelte-ignore state_referenced_locally: initial email should only be read once
  const initialEmail = email ?? "";

  const getInviteQuery = createQuery(() =>
    eq.queryOptions({
      enabled: !!inviteId,
      queryKey: ["invite", inviteId],
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* APIClient;

        return yield* client.Invite.getInviteInfo({ path: { id: inviteId as string } });
      }),
    }),
  );

  const expired = $derived(
    getInviteQuery.data ? new Date(getInviteQuery.data.expiresAt) < new Date() : false,
  );

  const form = superForm(
    defaults({ email: initialEmail }, effect(LoginFormSchema.pipe(Schema.mutable))),
    {
      SPA: true,
      validators: effectClient(LoginFormSchema.pipe(Schema.mutable)),
      validationMethod: "onsubmit",
      onUpdate: async ({ result: { type } }) => {
        if (type !== "success") return;

        try {
          await requestSignInOtp();
        } catch (error) {
          captureException(error);
          toast.error(m.auth_login_request_failed(), {
            description: dev
              ? `${error instanceof Error ? error.message : m.auth_login_request_failed()}`
              : m.common_feedback_try_again_sentence(),
          });
        }
      },
    },
  );

  const { form: formData, submitting, enhance } = form;
  const isDesktop = useIsDesktop();
  const standaloneIos = isStandaloneIos();
  let googlePending = $state(false);

  const signInWithGoogle = async () => {
    googlePending = true;
    try {
      stashGoogleSignInContext({ inviteId, continueTo });

      const callbackURL = new URL(resolve("/auth/google/complete"), window.location.href).href;
      const { error } = await auth.signIn.social({
        provider: "google",
        callbackURL,
        errorCallbackURL: callbackURL,
      });

      if (error) throw error;
    } catch (error) {
      captureException(error);
      toast.error(m.auth_login_google_start_failed());
      googlePending = false;
    }
  };

  const checkWaitlistAccess = async (emailAddress: string) => {
    const { error: waitlistError, data: waitlistData } = await auth.waitlist.add({
      email: emailAddress,
    });

    if (waitlistError) {
      throw waitlistError;
    }

    return {
      allowedAccess: waitlistData.allowedAccess,
      alreadyOnWaitlist: waitlistData.alreadyOnWaitlist ?? false,
      invitationExists: waitlistData.invitationExists ?? false,
      domainWorkspace: waitlistData.domainWorkspace ?? undefined,
    };
  };

  const sendOtp = async (emailAddress: string) => {
    const { error } = await auth.emailOtp.sendVerificationOtp({
      email: emailAddress,
      type: "sign-in",
    });

    if (error) {
      throw error;
    }
  };

  const requestSignInOtp = async () => {
    const trimmedEmail = $formData.email.trim();

    const { allowedAccess, alreadyOnWaitlist, invitationExists, domainWorkspace } =
      await checkWaitlistAccess(trimmedEmail);

    const hasVerifiedInvite = !!inviteId && invitationExists;

    if (!(allowedAccess || hasVerifiedInvite)) {
      await goto(resolve("/auth/waitlist"), {
        state: { email: trimmedEmail, alreadyOnWaitlist, invitationExists },
      });
      return;
    }

    await sendOtp(trimmedEmail);

    await goto(resolve("/auth/otp"), {
      state: {
        email: trimmedEmail,
        ...(inviteId ? { inviteId } : {}),
        ...(continueTo ? { continueTo } : {}),
        ...(domainWorkspace ? { domainWorkspace } : {}),
      },
    });
  };

  const id = $props.id();

  useTitle((titleStore) => {
    titleStore.title = m.auth_login_page_title();
  });
</script>

<div {...props} class={cn("flex flex-col gap-6", className)}>
  <form method="POST" use:enhance novalidate>
    <div class="flex flex-col gap-6">
      <BrandHeader>
        {#if getInviteQuery.data}
          <div class="flex items-center gap-2 pb-4 pt-2">
            <OrgAvatarWrapper
              src={wrapApollo(getInviteQuery.data.orgLogo)}
              srcset={buildAvatarSrcset({
                image: getInviteQuery.data.orgLogo,
                imageTransformedAt: getInviteQuery.data.orgImageTransformedAt,
              })}
              sizes="32px"
              name={getInviteQuery.data.orgName}
              orgId={getInviteQuery.data.orgId}
              class="size-8"
              fallbackClass="text-xs"
            />
            <p class="text-muted-foreground transition-all group-hover:text-primary">
              {getInviteQuery.data.orgName}
            </p>
          </div>
          {#if expired}
            <p class="text-center text-xs font-semibold text-destructive">
              {m.auth_invite_expired()}
            </p>
          {:else}
            <div class="text-center text-sm text-muted-foreground">
              {m.auth_login_invited_description({
                workspaceName: getInviteQuery.data.orgName,
                inviterName: getInviteQuery.data.inviterName,
              })}
            </div>
          {/if}
        {:else}
          <div class="text-center text-sm text-muted-foreground">
            {overrideDescription ?? m.auth_login_default_description()}
          </div>
        {/if}
      </BrandHeader>
      {#if !expired}
        <div class="flex flex-col gap-6">
          <div class="grid gap-3">
            <Form.Field {form} name="email">
              <Form.Control>
                {#snippet children({ props })}
                  <Label for="email-{id}">{m.common_forms_email()}</Label>
                  <Input
                    {...props}
                    id="email-{id}"
                    type="email"
                    placeholder="me@company.com"
                    autocomplete="email"
                    autocapitalize="none"
                    inputmode="email"
                    required
                    bind:value={$formData.email}
                    disabled={$submitting}
                    class="desktop:border-foreground/15 desktop:bg-foreground/[0.06] desktop:focus-visible:ring-1 desktop:focus-visible:ring-foreground/40"
                  />
                {/snippet}
              </Form.Control>
              <Form.FieldErrors />
            </Form.Field>
          </div>

          <Button
            type="submit"
            class="w-full bg-brand-700 text-white hover:bg-brand-600"
            disabled={$submitting}
          >
            {#if $submitting}
              <LoaderCircle class="animate-spin" />
              {m.common_status_working_on_it()}
            {:else}
              {m.common_actions_continue()}
            {/if}
          </Button>
        </div>
      {:else}
        <button
          type="button"
          class="mx-auto mt-8 flex w-fit max-w-sm items-center gap-2 text-center text-sm text-muted-foreground transition-colors hover:text-primary"
          onclick={() => goto(resolve("/"))}
        >
          <ArrowLeftIcon class="size-4" />
          {m.common_actions_go_back()}
        </button>
      {/if}
    </div>
  </form>
  {#if !(expired || isDesktop.current || standaloneIos)}
    <div class="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden="true">
      <span class="h-px flex-1 bg-border"></span>
      {m.auth_login_divider()}
      <span class="h-px flex-1 bg-border"></span>
    </div>
    <Button
      type="button"
      variant="outline"
      class="w-full"
      disabled={googlePending || $submitting}
      onclick={signInWithGoogle}
    >
      {#if googlePending}
        <LoaderCircle class="size-4 animate-spin" />
      {:else}
        <Google class="size-4" aria-hidden="true" />
      {/if}
      {m.auth_login_continue_with_google()}
    </Button>
  {/if}
</div>
