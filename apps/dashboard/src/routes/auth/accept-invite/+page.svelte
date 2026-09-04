<script lang="ts">
  import type { PageProps } from "./$types";
  import { Button } from "@reintersect/ui";
  import { createQuery } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import { BrandHeader } from "$lib/components";
  import { LoginForm } from "$lib/components/auth";
  import AuthCheckLoading from "$lib/components/authGuard/AuthCheckLoading.svelte";
  import { createAuthQuery } from "$lib/components/authQuery";
  import { APIClient, eq, WorkspaceRPCClient } from "$lib/effect";
  import { createLogoutMutation } from "$lib/logout";

  const { data }: PageProps = $props();
  const authQuery = createAuthQuery();
  const logoutMutation = createLogoutMutation({
    redirectTo: () => {
      const params = new URLSearchParams({ id: data.id });
      if (data.email) params.set("email", data.email);

      return `${resolve("/auth/accept-invite")}?${params.toString()}`;
    },
  });

  const inviteQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["invite", data.id],
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* APIClient;

        return yield* client.Invite.getInviteInfo({ path: { id: data.id } });
      }),
    }),
  );

  const expired = $derived(
    inviteQuery.data ? new Date(inviteQuery.data.expiresAt) < new Date() : false,
  );
  const inviteIsLoadedAndActive = $derived(!!inviteQuery.data && !expired);

  const authenticatedInviteQuery = createQuery(() =>
    eq.queryOptions({
      enabled: !!authQuery.data?.user?.id && inviteIsLoadedAndActive,
      retry: false,
      queryKey: ["authenticatedInvite", data.id, authQuery.data?.user?.id],
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* WorkspaceRPCClient;

        return yield* client.WorkspaceCheckInvite({ id: data.id });
      }),
    }),
  );

  const isSignedIn = $derived(!!authQuery.data?.user?.id);
  const isCheckingAuthenticatedInvite = $derived(
    isSignedIn &&
      inviteIsLoadedAndActive &&
      authenticatedInviteQuery.isPending &&
      !authenticatedInviteQuery.data,
  );
  const inviteMatchesSignedInUser = $derived(
    authenticatedInviteQuery.data?.matches === true && inviteIsLoadedAndActive,
  );
  const isInitialLoading = $derived(
    (authQuery.isPending && !authQuery.data) ||
      (inviteQuery.isPending && !inviteQuery.data) ||
      isCheckingAuthenticatedInvite,
  );

  const reportedInviteIds = new Set<string>();

  $effect(() => {
    if (authQuery.isPending && !authQuery.data) return;
    if (reportedInviteIds.has(data.id)) return;

    reportedInviteIds.add(data.id);
    analytics.capture("invite_link_opened", { is_signed_in: isSignedIn });
  });

  $effect(() => {
    if (!inviteMatchesSignedInUser) return;

    localStorage.setItem("reintersect::pendingInviteId", data.id);
    void goto(resolve("/onboarding/join-workspace"));
  });
</script>

{#if isInitialLoading}
  <AuthCheckLoading />
{:else if !authQuery.data?.user?.id}
  <LoginForm
    overrideDescription="To accept the invitation, create an account or sign in."
    inviteId={data.id}
    email={data.email}
  />
{:else if inviteMatchesSignedInUser}
  <AuthCheckLoading />
{:else}
  <div class="flex flex-col gap-6 text-center">
    <BrandHeader class="mb-2" title={null} />

    <div class="flex flex-col gap-2">
      <h1 class="text-xl font-semibold tracking-tight">Workspace invitation</h1>
      {#if expired}
        <p class="text-sm text-destructive">
          This invitation has expired. Please ask the inviter to send you a new one.
        </p>
      {:else}
        <p class="text-sm text-muted-foreground">
          This invitation is for a different account. Sign out to continue with the invited account,
          or go back to your workspace.
        </p>
      {/if}
    </div>

    {#if !expired}
      <div class="flex flex-col gap-3">
        <Button
          class="w-full"
          onclick={() => logoutMutation.mutate()}
          disabled={logoutMutation.isPending}
        >
          {#if logoutMutation.isPending}
            Signing out…
          {:else}
            Sign out and continue
          {/if}
        </Button>
        <Button variant="ghost" class="w-full" onclick={() => goto(resolve("/"))}>Go home</Button>
      </div>
    {/if}
  </div>
{/if}
