<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { Button, cn, Form, Input, Label } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { toast } from "svelte-sonner";
  import { defaults, superForm } from "sveltekit-superforms";
  import { effect, effectClient } from "sveltekit-superforms/adapters";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  // import { Google, Microsoft } from "$lib/components/icons";
  import { auth } from "$lib/authClient";
  import { LogoOnly } from "$lib/components";
  import { LoginFormSchema } from "$lib/components/auth/loginFormSchema";
  import { useTitle } from "$lib/hooks";
  import { dev } from "$lib/utils";
  import { createQuery } from "@tanstack/svelte-query";
  import { eq, APIClient } from "$lib/effect";
  import { Effect } from "effect";
  import { Avatar } from "@reintersect/ui";
  import { ArrowLeftIcon } from "@reintersect/ui/icons";

  interface Props {
    class?: string;
    overrideDescription?: string;
    inviteId?: string;
    email?: string;
  }

  const { class: className, overrideDescription, inviteId, email, ...props }: Props = $props();

  const getInviteQuery = createQuery(() =>
    eq.queryOptions({
      enabled: !!inviteId,
      queryKey: ["invite", inviteId],
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* APIClient;

        return yield* client.Invite.getInviteInfo({ path: { id: inviteId as string } });
      }),
    })
  );

  const expired = $derived(
    getInviteQuery.data ? new Date(getInviteQuery.data.expiresAt) < new Date() : false
  );

  const form = superForm(defaults({ email: email ?? "" }, effect(LoginFormSchema)), {
    SPA: true,
    validators: effectClient(LoginFormSchema),
    onUpdate: async ({ result: { type } }) => {
      if (type !== "success") return;

      try {
        await handleContinue();
      } catch (error) {
        captureException(error);
        toast.error("Failed to process request.", {
          description: dev
            ? `${error instanceof Error ? error.message : "Failed to process request."}`
            : "Please try again later.",
        });
      }
    },
  });

  const { form: formData, delayed, enhance } = form;

  const handleContinue = async () => {
    const { error: waitlistError, data: waitlistData } = await auth.waitlist.add({
      email: $formData.email as string,
    });

    if (waitlistError) {
      throw waitlistError;
    }

    const wasInvited = waitlistData.invitationExists && inviteId;

    if (!(waitlistData.allowedAccess || wasInvited)) {
      await goto("/auth/waitlist" as any, {
        state: {
          email: $formData.email as string,
          alreadyOnWaitlist: waitlistData?.alreadyOnWaitlist ?? false,
          invitationExists: waitlistData?.invitationExists ?? false,
        } as Record<string, unknown>,
      });
      return;
    }

    const { error } = await auth.emailOtp.sendVerificationOtp({
      email: $formData.email as string,
      type: "sign-in",
    });

    if (error) {
      throw error;
    }
    await goto(resolve("/auth/otp"), {
      state: { email: $formData.email as string, ...(inviteId ? { inviteId } : {}) },
    });
  };

  const id = $props.id();

  useTitle((titleStore) => {
    titleStore.title = "Sign in | Reintersect";
  });
</script>

<div {...props} class={cn("flex flex-col gap-6", className)}>
  <form method="POST" use:enhance>
    <div class="flex flex-col gap-6">
      <div class="flex flex-col items-center gap-2">
        <a href={resolve("/")} class="flex flex-col items-center gap-2 font-medium">
          <div class="flex items-center justify-center rounded-md">
            <LogoOnly class="h-10 w-fit" />
          </div>
          <span class="sr-only">Reintersect</span>
        </a>
        <h1 class="text-xl font-bold">Reintersect</h1>

        {#if getInviteQuery.data}
          <div class="flex items-center gap-2 pb-4 pt-2">
            <Avatar.Root class="size-8 rounded-md">
              <Avatar.Image src={getInviteQuery.data.orgLogo} alt={getInviteQuery.data.orgName} />
              <Avatar.Fallback class="size-8 rounded-md text-xs">
                {getInviteQuery.data.orgName.slice(0, 2).toUpperCase()}
              </Avatar.Fallback>
            </Avatar.Root>
            <p class="text-muted-foreground transition-all group-hover:text-primary">
              {getInviteQuery.data.orgName}
            </p>
          </div>
          {#if expired}
            <p class="text-center text-xs font-semibold text-red-600 dark:text-red-500">
              This invitation has expired. Please ask the inviter to send you a new one.
            </p>
          {:else}
            <div class="text-center text-sm {expired ? 'text-red-600 dark:text-red-500' : ''}">
              You've been invited to join {getInviteQuery.data.orgName} by {getInviteQuery.data
                .inviterName}. To continue, login or create an account.
            </div>
          {/if}
        {:else}
          <div class="text-center text-sm">
            {overrideDescription ?? "It's good to see you."}
          </div>
        {/if}
      </div>
      {#if !expired}
        <div class="flex flex-col gap-6">
          <div class="grid gap-3">
            <Form.Field {form} name="email">
              <Form.Control>
                {#snippet children({ props })}
                  <Label for="email-{id}">Email</Label>
                  <Input
                    {...props}
                    id="email-{id}"
                    type="email"
                    placeholder="me@company.com"
                    required
                    bind:value={$formData.email}
                    disabled={$delayed}
                  />
                {/snippet}
              </Form.Control>
              <Form.FieldErrors class="dark:text-red-600" />
            </Form.Field>
          </div>

          <Button
            type="submit"
            class="w-full bg-brand-700 text-white hover:bg-brand-600"
            disabled={$delayed}
          >
            {#if $delayed}
              <LoaderCircle class="animate-spin" /> Working on it...
            {:else}
              Continue
            {/if}
          </Button>
        </div>
      {:else}
        <button
          type="button"
          class="mx-auto mt-8 flex w-fit max-w-sm items-center gap-2 text-center text-sm text-muted-foreground transition-colors hover:text-primary"
          onclick={() => goto(resolve("/"))}
        >
          <ArrowLeftIcon class="size-4" /> Go back
        </button>
      {/if}

      <!-- <div
        class="after:border-border relative text-center text-sm after:absolute after:inset-0 after:top-1/2 after:z-0 after:flex after:items-center after:border-t"
      >
        <span class="bg-background text-muted-foreground relative z-10 px-2 uppercase"> Or </span>
      </div> -->
      <!-- <div class="grid gap-4 sm:grid-cols-2">
        <Button variant="outline" type="button" class="w-full">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
            <path
              d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"
              fill="currentColor"
            />
          </svg>
          Continue with Apple
        </Button>
        <Button variant="outline" type="button" class="w-full">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
            <path
              d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z"
              fill="currentColor"
            />
          </svg>
          Continue with Google
        </Button>
      </div> -->
    </div>
  </form>
  <!-- <div
    class="text-muted-foreground *:[a]:hover:text-primary *:[a]:underline *:[a]:underline-offset-4 text-balance text-center text-xs"
  >
    By clicking continue, you agree to our <a href="##">Terms of Service</a>
    and <a href="##">Privacy Policy</a>.
  </div> -->
</div>
