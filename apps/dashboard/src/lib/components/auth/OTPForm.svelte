<script lang="ts">
  import { InputOTP, Button, cn, Label, Form } from "@reintersect/ui";
  import { onMount } from "svelte";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { auth } from "$lib/authClient";
  import { page } from "$app/state";
  import { goto } from "$app/navigation";
  import { eden } from "$lib/backendClient";
  import { resolve } from "$app/paths";
  import { LogoOnly } from "..";
  import { dev } from "$app/environment";
  import { superForm } from "sveltekit-superforms";
  import { defaults } from "sveltekit-superforms/client";
  import { zod } from "sveltekit-superforms/adapters";
  import { otpFormSchema } from "./otpFormSchema";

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

  const acceptInviteMutation = eden.invite.accept.post.createMutation();

  const handleContinue = async () => {
    await auth.signIn.emailOtp({
      email: page.state.email ?? "",
      otp: $formData.otp,
    });

    const inviteId =
      page.state.inviteId || window.localStorage.getItem("reintersect::pendingInviteId");
    if (inviteId) {
      const result = await $acceptInviteMutation.mutateAsync({ inviteId });
      if (result.invitation?.organizationId) {
        await auth.organization.setActive({ organizationId: result.invitation.organizationId });
        window.localStorage.removeItem("reintersect::pendingInviteId");
      }
    }

    await queryClient.invalidateQueries({ queryKey: ["authContext"] });
    await queryClient.refetchQueries({ queryKey: ["authContext"] });
    await goto(resolve("/"));
  };

  onMount(() => {
    if (!dev && !page.state.email) {
      goto(resolve("/auth"));
    }
  });

  const id = $props.id();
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
          class="hover:bg-brand-600 bg-brand-700 w-full text-white"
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
