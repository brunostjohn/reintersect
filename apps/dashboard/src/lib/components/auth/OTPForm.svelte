<script lang="ts">
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Form, InputOTP, Label } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { onMount } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { toast } from "svelte-sonner";
  import { superForm } from "sveltekit-superforms";
  import { effect as effectAdapter, effectClient } from "sveltekit-superforms/adapters";
  import { defaults } from "sveltekit-superforms/client";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { auth } from "$lib/authClient";
  import { BrandHeader } from "$lib/components";
  import OTPResendAction from "$lib/components/auth/OTPResendAction.svelte";
  import { OTPFormSchema } from "$lib/components/auth/otpFormSchema";
  import { createSignInCompletion } from "$lib/components/auth/signInCompletion";
  import { useTitle } from "$lib/hooks";
  import { dev, leaveAppForUrl } from "$lib/utils";

  interface Props {
    class?: string;
  }

  const { class: className, ...props }: Props = $props();

  const completion = createSignInCompletion();
  const canAutoFocus = new MediaQuery("(hover: hover) and (pointer: fine)", false);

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
          error && typeof error === "object" && "message" in error ? error.message : "No message"; // i18n-ignore: dev-only error diagnostics
        const canErrorDoStatus =
          error && typeof error === "object" && "status" in error ? error.status : "No status"; // i18n-ignore: dev-only error diagnostics
        const canErrorDoStatusText =
          error && typeof error === "object" && "statusText" in error
            ? error.statusText
            : "No status text"; // i18n-ignore: dev-only error diagnostics
        const canErrorDoCode =
          error && typeof error === "object" && "code" in error ? error.code : "No code"; // i18n-ignore: dev-only error diagnostics
        toast.error(m.common_feedback_something_went_wrong(), {
          description: dev
            ? `Message: ${canErrorDoText}\n\nStatus code: ${canErrorDoStatus}\n\nStatus text: ${canErrorDoStatusText}\n\nError code: ${canErrorDoCode}` // i18n-ignore: dev-only error diagnostics
            : m.auth_otp_error_description(),
        });
      }
    },
  });

  const { form: formData, enhance, submitting, submit } = form;

  let otpRoot = $state<HTMLElement | null>(null);

  const focusOTPInput = () => {
    if (!canAutoFocus.current) return;

    otpRoot?.querySelector<HTMLInputElement>("input")?.focus();
  };

  const otpInputBehavior = (root: HTMLElement) => {
    otpRoot = root;

    return {
      destroy() {
        if (otpRoot === root) {
          otpRoot = null;
        }
      },
    };
  };

  interface GenericError {
    code?: string;
    message?: string;
    status?: number;
    statusText?: string;
  }

  const genericErrorHandler = async (error: GenericError) => {
    captureException(error);
    toast.error(m.common_feedback_something_went_wrong(), {
      description: dev
        ? `Message: ${error.message ?? "No message"}\n\nStatus code: ${error.status}\n\nStatus text: ${error.statusText}\n\nError code: ${error.code ?? "No code"}` // i18n-ignore: dev-only error diagnostics
        : m.auth_otp_error_description(),
    });
    await goto(resolve("/auth"));
    return;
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

    await completion.complete({
      method: "email_otp",
      inviteId: page.state.inviteId,
      continueTo: page.state.continueTo,
      connectInvite: page.state.connectInvite,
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
    titleStore.title = m.auth_otp_page_title();
  });
</script>

<div {...props} class={cn("flex flex-col gap-6", className)}>
  <form method="POST" use:enhance>
    <div class="flex flex-col gap-6">
      <BrandHeader description={m.auth_otp_description({ email: page.state.email ?? "" })} />
      <div class="flex flex-col gap-6">
        <div class="grid gap-3" use:otpInputBehavior>
          <Form.Field {form} name="otp">
            <Form.Control>
              {#snippet children({ props })}
                <Label for="otp-{id}" class="sr-only">{m.auth_otp_label()}</Label>
                <InputOTP.Root
                  {...props}
                  autofocus={canAutoFocus.current}
                  data-1p-ignore="true"
                  data-bwignore="true"
                  data-lpignore="true"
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
            {m.auth_otp_invalid()}
          </p>
        {/if}

        <Button
          type="submit"
          class="w-full bg-brand-700 text-white hover:bg-brand-600"
          disabled={$submitting}
        >
          {#if $submitting}
            <LoaderCircle class="animate-spin" />
            {m.common_status_working_on_it()}
          {:else}
            {m.common_actions_sign_in()}
          {/if}
        </Button>

        <div class="-mt-3 flex flex-col items-center gap-3">
          {#if page.state.email}
            <OTPResendAction
              email={page.state.email}
              connectInvite={page.state.connectInvite}
              onResent={handleResentOTP}
            />
          {/if}

          <a
            href={resolve("/auth")}
            class="flex w-fit items-center gap-2 text-center text-sm text-muted-foreground/80 transition-colors hover:text-primary"
          >
            <ArrowLeftIcon class="size-4" />
            {m.common_actions_go_back()}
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
