<script lang="ts">
  import { Button, cn } from "@reintersect/ui";
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { LogoOnly } from "$lib/components";
  import { useTitle } from "$lib/hooks";

  const pageState = page.state as
    | { email: string; alreadyOnWaitlist?: boolean; invitationExists?: boolean }
    | undefined;
  const email = pageState?.email;
  const alreadyOnWaitlist = pageState?.alreadyOnWaitlist ?? false;

  onMount(() => {
    if (!page.state.email) {
      console.error("You are not allowed to access this page directly");
      goto(resolve("/auth"));
      return;
    }
  });

  useTitle((titleStore) => {
    titleStore.title = "You're on the waitlist | Reintersect";
  });
</script>

<div class={cn("flex flex-col gap-6")}>
  <div class="flex flex-col gap-6">
    <div class="flex flex-col items-center gap-2">
      <a href={resolve("/")} class="flex flex-col items-center gap-2 font-medium">
        <div class="flex items-center justify-center rounded-md">
          <LogoOnly class="h-10 w-fit" />
        </div>
        <span class="sr-only">Reintersect</span>
      </a>
      <h1 class="text-xl font-bold">Reintersect</h1>
    </div>
    <div class="flex flex-col gap-6">
      <div class="flex flex-col gap-4 text-center">
        <h2 class="text-2xl font-semibold">You're on the waitlist!</h2>
        <p class="text-sm text-muted-foreground">
          {#if alreadyOnWaitlist}
            <strong>{email ?? "you"}</strong>
            {email ? "is" : "are"}
            already on our waitlist. We'll notify you when your account is ready.
          {:else}
            We've added <strong>{email ?? "you"}</strong> to our waitlist. We'll notify you when
            your account is ready.
          {/if}
          <br>
          <br>
          If you've received an invitation, use it to skip the wait and get started!
        </p>
      </div>
      <Button href={resolve("/")} class="w-full bg-brand-700 text-white hover:bg-brand-600">
        Return to Login
      </Button>
    </div>
  </div>
</div>
