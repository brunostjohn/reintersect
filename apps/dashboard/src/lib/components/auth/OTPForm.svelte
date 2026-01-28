<script lang="ts">
  import { InputOTP, Button, cn, Label, Form } from "@reintersect/ui";
  import { onMount, tick } from "svelte";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { auth } from "$lib/authClient";
  import { page } from "$app/state";
  import { goto } from "$app/navigation";
  import { edenRaw } from "$lib/backendClient";
  import { resolve } from "$app/paths";
  import { LogoOnly } from "..";
  import { dev } from "$lib/utils";
  import { superForm } from "sveltekit-superforms";
  import { defaults } from "sveltekit-superforms/client";
  import { zod } from "sveltekit-superforms/adapters";
  import { otpFormSchema } from "./otpFormSchema";
  import { captureException } from "@sentry/sveltekit";
  import { toast } from "svelte-sonner";
  import { useTitle } from "$lib/hooks";

  interface Props {
    class?: string;
  }

  const { class: className, ...props }: Props = $props();

  const queryClient = useQueryClient();

  const form = superForm(defaults(zod(otpFormSchema)), {
    SPA: true,
    validators: zod(otpFormSchema),
    onUpdate: async ({ result: { type } }) => {
      if (type !== "success") return;
      await handleContinue();
    },
  });

  const { form: formData, enhance, delayed, submit } = form;

  let otpRootRef = $state<HTMLElement | null>(null);

  // Auto-focus and select the first OTP input field on mount
  $effect(() => {
    if (!otpRootRef) return;
    tick().then(() => {
      const firstInput = otpRootRef?.querySelector<HTMLInputElement>("input");
      if (firstInput) {
        firstInput.focus();
        firstInput.select();
      }
    });
  });

  const acceptInviteMutation = createMutation(() => ({
    mutationFn: async (inviteId: string) => {
      const { data, error } = await edenRaw.invite.accept.post(
        { inviteId },
        {
          headers: {
            transformed: true,
          },
        }
      );
      if (error)
        throw error instanceof Error
          ? error
          : new Error("Failed to accept invite", { cause: error });
      return data;
    },
  }));

  const genericErrorHandler = async (error: {
    code?: string;
    message?: string;
    status?: number;
    statusText?: string;
  }) => {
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

    const result = await acceptInviteMutation.mutateAsync(inviteId);
    if (result.invitation?.organizationId) {
      await auth.organization.setActive({ organizationId: result.invitation.organizationId });
      window.localStorage.removeItem("reintersect::pendingInviteId");
      window.localStorage.setItem(
        "reintersect::acceptedRecentInvite",
        result.invitation.organizationId
      );
    }

    return { organizationId: result.invitation?.organizationId as string };
  };

  const handleContinue = async () => {
    const { error } = await auth.signIn.emailOtp({
      email: page.state.email ?? "",
      otp: $formData.otp,
    });

    if (error) {
      await genericErrorHandler(error);
      return;
    }

    const { data: sessionData, error: sessionError } = await auth.getSession();
    if (dev) console.log("sessionData", sessionData);
    if (sessionError) {
      await genericErrorHandler(sessionError);
      await goto(resolve("/auth"));
      return;
    }

    const inviteId =
      page.state.inviteId || window.localStorage.getItem("reintersect::pendingInviteId");

    const acceptedInvite = await handleAcceptInvite(inviteId);

    // @ts-expect-error - this exists
    if (!sessionData.user.firstName || !sessionData.user.lastName) {
      await goto(resolve("/onboarding/you"));
      return;
    }

    const { data: orgs, error: orgsError } = await auth.organization.list();
    if (orgsError) {
      await genericErrorHandler(orgsError);
      return;
    }

    // @ts-expect-error - this exists
    if (orgs?.length === 0 && !(sessionData.user.firstName && sessionData.user.lastName)) {
      await goto(resolve("/onboarding/you"), {
        state: acceptedInvite
          ? { acceptedInvite: { organizationId: acceptedInvite.organizationId } }
          : undefined,
      });
      return;
    }

    // @ts-expect-error - this exists
    if (orgs?.length === 0 && sessionData.user.firstName && sessionData.user.lastName) {
      await goto(resolve("/onboarding/workspace"));
      return;
    }

    // @ts-expect-error - this exists
    if (orgs?.length && !sessionData?.session?.activeOrganizationId) {
      await goto(resolve("/auth/pick-org"));
      return;
    }

    await queryClient.invalidateQueries({ queryKey: ["authContext"] });
    await queryClient.refetchQueries({ queryKey: ["authContext"] });
    await goto(resolve("/"), {
      state: acceptedInvite
        ? { acceptedInvite: { organizationId: acceptedInvite.organizationId } }
        : undefined,
    });
  };

  onMount(() => {
    if (!dev && !page.state.email) {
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
      <div class="flex flex-col items-center gap-2">
        <a href={resolve("/")} class="flex flex-col items-center gap-2 font-medium">
          <div class="flex items-center justify-center rounded-md">
            <LogoOnly class="h-10 w-fit" />
          </div>
          <span class="sr-only">Reintersect</span>
        </a>
        <h1 class="text-xl font-bold">Reintersect</h1>
        <div class="text-center text-sm">
          Enter the One Time Passcode sent to {page.state.email}.
        </div>
      </div>
      <div class="flex flex-col gap-6">
        <div class="grid gap-3">
          <Form.Field {form} name="otp">
            <Form.Control>
              {#snippet children({ props })}
                <Label for="otp-{id}" class="sr-only">One Time Passcode</Label>
                <InputOTP.Root
                  {...props}
                  maxlength={6}
                  class="w-full"
                  onComplete={() => submit()}
                  id="otp-{id}"
                  bind:value={$formData.otp}
                  bind:ref={otpRootRef}
                >
                  {#snippet children({ cells })}
                    <InputOTP.Group class="w-full">
                      {#each cells.slice(0, 3) as cell, i (i)}
                        <InputOTP.Slot {cell} class="w-full" />
                      {/each}
                    </InputOTP.Group>
                    <InputOTP.Separator />
                    <InputOTP.Group class="w-full">
                      {#each cells.slice(3, 6) as cell, i (i)}
                        <InputOTP.Slot {cell} class="w-full" />
                      {/each}
                    </InputOTP.Group>
                  {/snippet}
                </InputOTP.Root>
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
            Sign in
          {/if}
        </Button>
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
