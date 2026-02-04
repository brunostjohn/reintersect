<script lang="ts">
  import { Input, Button, cn, Label, Form } from "@reintersect/ui";
  import { toast } from "svelte-sonner";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { captureException } from "@sentry/sveltekit";
  // import { Google, Microsoft } from "$lib/components/icons";
  import { auth } from "$lib/authClient";
  import { goto } from "$app/navigation";
  import { dev } from "$lib/utils";
  import { LogoOnly } from "..";
  import { resolve } from "$app/paths";
  import { superForm, defaults } from "sveltekit-superforms";
  import { zod, zodClient } from "sveltekit-superforms/adapters";
  import { loginFormSchema } from "./loginFormSchema";
  import { useTitle } from "$lib/hooks";

  interface Props {
    class?: string;
    overrideDescription?: string;
    inviteId?: string;
  }

  const { class: className, overrideDescription, inviteId, ...props }: Props = $props();

  const form = superForm(defaults(zod(loginFormSchema)), {
    SPA: true,
    validators: zodClient(loginFormSchema),
    onUpdate: async ({ result: { type } }) => {
      if (type !== "success") return;
      await handleContinue();
    },
  });

  const { form: formData, delayed, enhance } = form;

  const handleContinue = async () => {
    const { error: waitlistError, data: waitlistData } = await auth.waitlist.add({
      email: $formData.email as string,
    });
    if (waitlistError) {
      captureException(waitlistError);
      toast.error("Failed to process request.", {
        description: dev
          ? `${waitlistError.message ?? "Failed to process request."}`
          : "Please try again later.",
      });
      $delayed = false;
      return;
    }

    const wasInvited = waitlistData.invitationExists && inviteId;

    if (!waitlistData.allowedAccess && !wasInvited) {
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
      captureException(error);
      toast.error("Failed to send OTP.", {
        description: dev ? error.message : "Please try again later.",
      });
      $delayed = false;
      return;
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
        <div class="text-center text-sm">
          {overrideDescription ?? "It's good to see you."}
        </div>
      </div>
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
