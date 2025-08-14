<script lang="ts">
  import { Card, Label, Input, Button, cn } from "@reintersect/ui";
  import { toast } from "svelte-sonner";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { captureException } from "@sentry/sveltekit";
  import { Google, Microsoft } from "$lib/components/icons";
  import { auth } from "$lib/authClient";
  import { goto } from "$app/navigation";
  import { dev } from "$app/environment";

  interface Props {
    class?: string;
    overrideTitle?: string;
    overrideDescription?: string;

    inviteId?: string;
  }

  const {
    class: className,
    overrideTitle,
    overrideDescription,
    inviteId,
    ...props
  }: Props = $props();

  let emailField = $state("");
  let loading = $state(false);
  const handleContinue = async () => {
    loading = true;
    const { error } = await auth.emailOtp.sendVerificationOtp({
      email: emailField,
      type: "sign-in",
    });
    if (error) {
      captureException(error);
      toast.error("Failed to send OTP.", {
        description: dev
          ? `Message: ${error.message ?? "No message"}\n\nStatus code: ${error.status}\n\nStatus text: ${error.statusText}\n\nError code: ${error.code ?? "No code"}`
          : "Please try again later.",
      });
      loading = false;
      return;
    }
    await goto("/auth/otp", {
      state: { email: emailField, ...(inviteId ? { inviteId } : {}) },
    });
    loading = false;
  };
</script>

<div class={cn("no-drag flex min-w-96 flex-col gap-6", className)} {...props}>
  <Card.Root class="border-transparent">
    <Card.Header class="text-center">
      <Card.Title class="text-xl">{overrideTitle ?? "Welcome back."}</Card.Title>
      <Card.Description>
        {overrideDescription ?? "Enter your email to continue."}
      </Card.Description>
    </Card.Header>
    <Card.Content>
      <form>
        <div class="grid gap-6">
          <!-- <div class="flex flex-col gap-4">
            <Button variant="outline" class="w-full">
              <Microsoft />
              Sign in with Microsoft
            </Button>
            <Button variant="outline" class="w-full">
              <Google class="dark:fill-white" />
              Sign in with Google
            </Button>
          </div>
          <div
            class="relative text-center text-sm after:absolute after:inset-0 after:top-1/2 after:z-0 after:flex after:items-center after:border-t after:border-border"
          >
            <span
              class="relative z-10 bg-background px-2 font-semibold uppercase text-muted-foreground"
            >
              Or
            </span>
          </div> -->
          <div class="grid gap-6">
            <div class="grid gap-2">
              <!-- <Label for="email">Email</Label> -->
              <Input
                id="email"
                type="email"
                placeholder="john@company.com"
                bind:value={emailField}
                required
              />
            </div>
            <Button
              type="submit"
              class="bg-brand-600 hover:bg-brand-700 w-full text-white"
              onclick={handleContinue}
              disabled={loading}
            >
              {#if loading}
                <LoaderCircle class="animate-spin" /> Please wait...
              {:else}
                Continue
              {/if}
            </Button>
          </div>
        </div>
      </form>
    </Card.Content>
  </Card.Root>
  <!-- <div
    class="text-muted-foreground [&_a]:hover:text-primary text-balance text-center text-xs [&_a]:underline [&_a]:underline-offset-4"
  >
    By clicking continue, you agree to our <a href="/legal/terms">Terms of Service</a>{" "}
    and <a href="/legal/privacy">Privacy Policy</a>.
  </div> -->
</div>
