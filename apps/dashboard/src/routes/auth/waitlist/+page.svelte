<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { BrandHeader } from "$lib/components";
  import { useTitle } from "$lib/hooks";

  const pageState = page.state as
    | {
        email?: string;
        alreadyOnWaitlist?: boolean;
        invitationExists?: boolean;
        fromGoogle?: boolean;
      }
    | undefined;
  const email = pageState?.email;
  const alreadyOnWaitlist = pageState?.alreadyOnWaitlist ?? false;

  onMount(() => {
    if (!(page.state.email || pageState?.fromGoogle)) {
      console.error("You are not allowed to access this page directly");
      goto(resolve("/auth"));
      return;
    }
  });

  useTitle((titleStore) => {
    titleStore.title = m.auth_waitlist_page_title();
  });
</script>

<div class={cn("flex flex-col gap-6")}>
  <div class="flex flex-col gap-6">
    <BrandHeader />
    <div class="flex flex-col gap-6">
      <div class="flex flex-col gap-4 text-center">
        <h2 class="text-2xl font-semibold">{m.auth_waitlist_heading()}</h2>
        <p class="text-sm text-muted-foreground">
          {#if alreadyOnWaitlist}
            <strong>{email ?? m.auth_waitlist_email_fallback()}</strong>
            {email ? m.auth_waitlist_already_on_single() : m.auth_waitlist_already_on_fallback()}
          {:else}
            {m.auth_waitlist_added_prefix()}
            <strong>{email ?? m.auth_waitlist_email_fallback()}</strong>
            {m.auth_waitlist_added_suffix()}
          {/if}
          <br>
          <br>
          {m.auth_waitlist_invitation_hint()}
        </p>
      </div>
      <Button href={resolve("/")} class="w-full bg-brand-700 text-white hover:bg-brand-600">
        {m.auth_waitlist_return_to_login()}
      </Button>
    </div>
  </div>
</div>
