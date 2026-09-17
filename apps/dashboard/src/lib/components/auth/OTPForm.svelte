<script lang="ts">
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { Button, cn, Form, InputOTP, Label } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { superForm } from "sveltekit-superforms";
  import { effect as effectAdapter, effectClient } from "sveltekit-superforms/adapters";
  import { defaults } from "sveltekit-superforms/client";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import { auth } from "$lib/authClient";
  import { BrandHeader } from "$lib/components";
  import OTPResendAction from "$lib/components/auth/OTPResendAction.svelte";
  import { OTPFormSchema } from "$lib/components/auth/otpFormSchema";
  import { getAuthRedirectDestination } from "$lib/components/authGuard/decision";
  import { createAuthQuery } from "$lib/components/authQuery";
  import { ONBOARDING_FINISH_PATH_STORAGE_KEY } from "$lib/components/onboarding/useOnboardingFlow.svelte";
  import { eq, InviteRPCClient } from "$lib/effect";
  import { useTitle } from "$lib/hooks";
  import { dev, leaveAppForUrl } from "$lib/utils";

  interface Props {
    class?: string;
  }

  const { class: className, ...props }: Props = $props();

  const queryClient = useQueryClient();
  const authQuery = createAuthQuery();

  let hasInvalidOTP = $state(false);

  const form = superForm(defaults(effectAdapter(OTPFormSchema)), {
    SPA: true,
    validators: effectClient(OTPFormSchema),
    onUpdate: async ({ result: { type } }) => {
      if (type !== "success") return;

      try {
        await handleContinue();
      } catch (error) {
        form.reset();
        captureException(error);
        const canErrorDoText =
          error && typeof error === "object" && "message" in error ? error.message : "No message";
        const canErrorDoStatus =
          error && typeof error === "object" && "status" in error ? error.status : "No status";
        const canErrorDoStatusText =
          error && typeof error === "object" && "statusText" in error
            ? error.statusText
            : "No status text";
        const canErrorDoCode =
          error && typeof error === "object" && "code" in error ? error.code : "No code";
        toast.error("Something went wrong.", {
          description: dev
            ? `Message: ${canErrorDoText}\n\nStatus code: ${canErrorDoStatus}\n\nStatus text: ${canErrorDoStatusText}\n\nError code: ${canErrorDoCode}`
            : "We've encountered an error. Please try again.",
        });
      }
    },
  });

  const { form: formData, enhance, delayed, submit } = form;

  let otpRoot: HTMLElement | null = null;

  const configureOTPInputs = (root: HTMLElement) => {
    for (const input of root.querySelectorAll<HTMLInputElement>("input")) {
      input.setAttribute("autocomplete", "one-time-code");
      input.setAttribute("data-1p-ignore", "true");
      input.setAttribute("data-bwignore", "true");
      input.setAttribute("data-lpignore", "true");
    }
  };

  const focusOTPInput = () => {
    otpRoot?.querySelector<HTMLInputElement>("input")?.focus();
  };

  const otpInputBehavior = (root: HTMLElement) => {
    otpRoot = root;

    requestAnimationFrame(() => {
      configureOTPInputs(root);
      focusOTPInput();
    });

    return {
      destroy() {
        if (otpRoot === root) {
          otpRoot = null;
        }
      },
    };
  };

  const acceptInviteMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (inviteId: string) {
        const client = yield* InviteRPCClient;

        return yield* client.AcceptInvite({ id: inviteId });
      }),
    }),
  );

  interface GenericError {
    code?: string;
    message?: string;
    status?: number;
    statusText?: string;
  }

  const genericErrorHandler = async (error: GenericError) => {
    captureException(error);
    toast.error("Something went wrong.", {
      description: dev
        ? `Message: ${error.message ?? "No message"}\n\nStatus code: ${error.status}\n\nStatus text: ${error.statusText}\n\nError code: ${error.code ?? "No code"}`
        : "We've encountered an error. Please try again.",
    });
    await goto(resolve("/auth"));
    return;
  };

  const handleAcceptInvite = async (inviteId?: string | null) => {
    if (!inviteId) {
      return false;
    }

    try {
      const result = await acceptInviteMutation.mutateAsync(inviteId);
      if (result.invitation?.organizationId) {
        await auth.organization.setActive({ organizationId: result.invitation.organizationId });
        localStorage.removeItem("reintersect::pendingInviteId");
        localStorage.setItem("reintersect::acceptedRecentInvite", result.invitation.organizationId);
      }

      return {
        organizationId: result.invitation?.organizationId as string,
        landingPath: result.landingPath,
      };
    } catch (error) {
      captureException(error);
      localStorage.removeItem("reintersect::pendingInviteId");
      return false;
    }
  };

  const handleContinue = async () => {
    hasInvalidOTP = false;
    const { error } = await auth.signIn.emailOtp(
      {
        email: page.state.email ?? "",
        otp: $formData.otp,
        fetchOptions: {
          redirect: "error",
        },
      },
      {
        onResponse: ({ response }: { response: Response }) => {
          if (response.redirected && response.status === 302 && response.headers.get("Location")) {
            void leaveAppForUrl(response.headers.get("Location") ?? "");
          }
        },
      },
    );

    if (error && "code" in error && error.code === "INVALID_OTP") {
      hasInvalidOTP = true;
      $formData.otp = "";

      focusOTPInput();

      return;
    }

    if (error) {
      await genericErrorHandler(error);
      return;
    }

    const { data: sessionData, error: sessionError } = await auth.getSession();
    if (sessionError) {
      await genericErrorHandler(sessionError);
      await goto(resolve("/auth"));
      return;
    }

    if (!(sessionData?.session && sessionData.user)) {
      analytics.capture("sign_in_session_failed", {
        method: "email_otp",
        reason: "missing_session",
      });
      toast.error("Couldn't sign in. Please try again.");
      await goto(resolve("/auth"));
      return;
    }

    const inviteId = page.state.inviteId || localStorage.getItem("reintersect::pendingInviteId");

    const acceptedInvite = await handleAcceptInvite(inviteId);
    const landingPath = acceptedInvite ? acceptedInvite.landingPath : null;

    if (landingPath) {
      sessionStorage.setItem(ONBOARDING_FINISH_PATH_STORAGE_KEY, landingPath);
    } else {
      sessionStorage.removeItem(ONBOARDING_FINISH_PATH_STORAGE_KEY);
    }

    if (page.state.continueTo) {
      await leaveAppForUrl(page.state.continueTo);
      return;
    }

    await queryClient.invalidateQueries({ queryKey: ["authContext"] });
    const { data } = await authQuery.refetch();

    const pendingInviteId = acceptedInvite ? undefined : (inviteId ?? undefined);
    const destination = getAuthRedirectDestination(data, pendingInviteId);

    await goto(resolve(destination.targetPath), {
      state: acceptedInvite
        ? { acceptedInvite: { organizationId: acceptedInvite.organizationId } }
        : undefined,
    });
  };

  const handleResentOTP = () => {
    $formData.otp = "";
    hasInvalidOTP = false;

    focusOTPInput();
  };

  onMount(() => {
    if (!page.state.email) {
      goto(resolve("/auth"));
      return;
    }
  });

  const id = $props.id();

  useTitle((titleStore) => {
    titleStore.title = "Confirm your code | Reintersect";
  });
</script>

<div {...props} class={cn("flex flex-col gap-6", className)}>
  <form method="POST" use:enhance>
    <div class="flex flex-col gap-6">
      <BrandHeader description="Enter the One Time Passcode sent to {page.state.email}." />
      <div class="flex flex-col gap-6">
        <div class="grid gap-3" use:otpInputBehavior>
          <Form.Field {form} name="otp">
            <Form.Control>
              {#snippet children({ props })}
                <Label for="otp-{id}" class="sr-only">One Time Passcode</Label>
                <InputOTP.Root
                  {...props}
                  maxlength={6}
                  pattern="^[0-9]*$"
                  class="w-full"
                  onComplete={() => submit()}
                  id="otp-{id}"
                  bind:value={$formData.otp}
                >
                  {#snippet children({ cells })}
                    <InputOTP.Group class="w-full desktop:gap-2">
                      {#each cells.slice(0, 3) as cell, i (i)}
                        <InputOTP.Slot
                          {cell}
                          class="w-full desktop:rounded-md desktop:border-l desktop:border-foreground/15 desktop:bg-foreground/[0.06] desktop:ring-foreground/40 {cell.isActive ? "desktop:ring-1" : ""}"
                        />
                      {/each}
                    </InputOTP.Group>
                    <InputOTP.Separator />
                    <InputOTP.Group class="w-full desktop:gap-2">
                      {#each cells.slice(3, 6) as cell, i (i)}
                        <InputOTP.Slot
                          {cell}
                          class="w-full desktop:rounded-md desktop:border-l desktop:border-foreground/15 desktop:bg-foreground/[0.06] desktop:ring-foreground/40 {cell.isActive ? "desktop:ring-1" : ""}"
                        />
                      {/each}
                    </InputOTP.Group>
                  {/snippet}
                </InputOTP.Root>
              {/snippet}
            </Form.Control>
            <Form.FieldErrors />
          </Form.Field>
        </div>

        {#if hasInvalidOTP}
          <p class="text-center text-sm font-semibold text-destructive">
            Invalid OTP. Please try again.
          </p>
        {/if}

        <Button
          type="submit"
          class="w-full bg-brand-700 text-white hover:bg-brand-600"
          disabled={$delayed}
        >
          {#if $delayed}
            <LoaderCircle class="animate-spin" />
            Working on it...
          {:else}
            Sign in
          {/if}
        </Button>

        <div class="-mt-3 flex flex-col items-center gap-3">
          {#if page.state.email}
            <OTPResendAction email={page.state.email} onResent={handleResentOTP} />
          {/if}

          <a
            href={resolve("/auth")}
            class="flex w-fit items-center gap-2 text-center text-sm text-muted-foreground/80 transition-colors hover:text-primary"
          >
            <ArrowLeftIcon class="size-4" />
            Go back
          </a>
        </div>
      </div>
    </div>
  </form>
  <!-- <div
    class="text-muted-foreground *:[a]:hover:text-primary *:[a]:underline *:[a]:underline-offset-4 text-balance text-center text-xs"
  >
    By clicking continue, you agree to our <a href="##">Terms of Service</a>
    and <a href="##">Privacy Policy</a>.
  </div> -->
</div>
