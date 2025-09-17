<script lang="ts">
  import { Card, InputOTP, Button, cn } from "@reintersect/ui";
  import { onMount } from "svelte";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { auth } from "$lib/authClient";
  import { page } from "$app/state";
  import { goto } from "$app/navigation";
  import { eden } from "$lib/backendClient";
  import { resolve } from "$app/paths";

  interface Props {
    class?: string;
  }

  const { class: className, ...props }: Props = $props();

  const queryClient = useQueryClient();

  let otp = $state("");
  let loading = $state(false);

  const acceptInviteMutation = eden.invite.accept.post.createMutation();

  const handleContinue = async () => {
    loading = true;
    await auth.signIn.emailOtp({
      email: page.state.email ?? "",
      otp,
    });
    if (page.state.inviteId) {
      const result = await $acceptInviteMutation.mutateAsync({ inviteId: page.state.inviteId });
      if (result.invitation?.organizationId) {
        await auth.organization.setActive({ organizationId: result.invitation.organizationId });
      }
    }

    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["session"] }),
      queryClient.refetchQueries({ queryKey: ["session"] }),
      queryClient.invalidateQueries({ refetchType: "all" }),
    ]);
    loading = false;
    await goto(resolve("/"));
  };

  onMount(() => {
    if (!page.state.email) {
      goto(resolve("/auth"));
    }
  });
</script>

<div class={cn("no-drag flex min-w-96 flex-col gap-6", className)} {...props}>
  <Card.Root class="border-transparent">
    <Card.Header class="text-center">
      <Card.Title class="text-xl">Welcome back.</Card.Title>
      <Card.Description>Enter the One Time Passcode sent to {page.state.email}.</Card.Description>
    </Card.Header>
    <Card.Content>
      <form>
        <div class="grid gap-6">
          <div class="grid gap-6">
            <div class="grid gap-2">
              <InputOTP.Root
                maxlength={6}
                class="w-full"
                onComplete={handleContinue}
                bind:value={otp}
              >
                {#snippet children({ cells })}
                  <InputOTP.Group class="w-full">
                    {#each cells.slice(0, 3) as cell}
                      <InputOTP.Slot {cell} class="w-full" />
                    {/each}
                  </InputOTP.Group>
                  <InputOTP.Separator />
                  <InputOTP.Group class="w-full">
                    {#each cells.slice(3, 6) as cell}
                      <InputOTP.Slot {cell} class="w-full" />
                    {/each}
                  </InputOTP.Group>
                {/snippet}
              </InputOTP.Root>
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
              {/if}</Button
            >
          </div>
        </div>
        <Button variant="ghost" class="mt-2 w-full" href="../" disabled={loading}>Go back</Button>
      </form>
    </Card.Content>
  </Card.Root>
  <!-- <div
    class="text-balance text-center text-xs text-muted-foreground [&_a]:underline [&_a]:underline-offset-4 [&_a]:hover:text-primary"
  >
    By clicking continue, you agree to our <a href="/legal/terms">Terms of Service</a>{" "}
    and <a href="/legal/privacy">Privacy Policy</a>.
  </div> -->
</div>
