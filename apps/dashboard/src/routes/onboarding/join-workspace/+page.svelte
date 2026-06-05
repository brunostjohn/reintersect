<script lang="ts">
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import { Button } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { Effect, Option } from "effect";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { auth, handleSignOut } from "$lib/authClient";
  import { LogoOnly, OrgAvatarWrapper } from "$lib/components";
  import { createAuthQuery } from "$lib/components/authQuery";
  import { eq, InviteRPCClient, WorkspaceRPCClient } from "$lib/effect";
  import { BetterAuthClientError } from "$lib/effect/errors";
  import { useTitle } from "$lib/hooks";
  import { dev, wrapApollo } from "$lib/utils";

  const pendingInviteStorageKey = "reintersect::pendingInviteId";

  const qc = useQueryClient();
  const authQuery = createAuthQuery();
  const inviteId = page.state.inviteId ?? localStorage.getItem(pendingInviteStorageKey);

  const inviteQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["workspaceInvite", inviteId],
      enabled: !!inviteId,
      retry: false,
      queryFn: Effect.fnUntraced(function* () {
        const rpc = yield* WorkspaceRPCClient;
        const id = inviteId ?? "";

        return yield* rpc.WorkspaceGetInvite({ id });
      }),
    }),
  );

  onMount(() => {
    if (!(inviteId || dev)) {
      goto(resolve("/"));
    }
  });

  $effect(() => {
    if (!inviteQuery.isError) return;

    localStorage.removeItem(pendingInviteStorageKey);
    void goto(resolve("/"));
  });

  useTitle((titleStore) => {
    titleStore.title = "Join workspace | Reintersect";
  });

  const signOut = async () => {
    localStorage.removeItem(pendingInviteStorageKey);
    await handleSignOut(qc);
  };

  const joinWorkspaceMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["joinWorkspace"],
      mutationFn: Effect.fnUntraced(function* (acceptedInviteId: string) {
        const client = yield* InviteRPCClient;

        const acceptInviteResult = yield* client.AcceptInvite({ id: acceptedInviteId });

        yield* Effect.tryPromise({
          try: async () =>
            await auth.organization.setActive({
              organizationId: acceptInviteResult.invitation.organizationId,
              fetchOptions: {
                throw: true,
              },
            }),
          catch: (error) =>
            new BetterAuthClientError({
              message: "failed to set active organization",
              cause: error,
            }),
        });

        return acceptInviteResult;
      }),
      onSuccess: async () => {
        localStorage.removeItem(pendingInviteStorageKey);
        await qc.invalidateQueries({ queryKey: ["authContext"] });
        await qc.refetchQueries({ queryKey: ["authContext"] });
        await goto(resolve("/"));
      },
      onError: (e) => {
        captureException(e);
        toast.error("Failed to join workspace");
      },
    }),
  );

  const handleJoin = () => {
    if (!inviteId) {
      localStorage.removeItem(pendingInviteStorageKey);
      goto(resolve("/"));
      return;
    }

    joinWorkspaceMutation.mutate(inviteId);
  };

  const optionalImage = (value: Option.Option<string> | undefined) =>
    value ? Option.getOrNull(value) : null;
</script>

<div class="align-center flex h-full w-full flex-row justify-center gap-4">
  <div class="min-w-md my-auto flex w-full max-w-sm flex-col gap-6 pb-24">
    <div class="flex flex-col items-center gap-6 text-center">
      <div class="flex flex-col items-center gap-2">
        <div class="flex flex-col items-center gap-2 font-medium">
          <LogoOnly class="h-10 w-fit" />
          <span class="sr-only">Reintersect</span>
        </div>
        <h1 class="text-xl font-bold">Reintersect</h1>
        <div class="text-center text-sm">We've got an invite for you.</div>
      </div>

      <div class="mx-auto flex w-fit items-center gap-2" data-testid="joinWorkspaceOrg">
        <OrgAvatarWrapper
          src={wrapApollo(optionalImage(inviteQuery.data?.orgProfile))}
          name={inviteQuery.data?.orgName}
          orgId={inviteQuery.data?.orgId ?? ""}
          class="size-8"
          fallbackClass="text-xs"
        />
        <span class="text-sm text-muted-foreground">{inviteQuery.data?.orgName}</span>
      </div>

      {#if inviteQuery.data}
        <div class="flex flex-col gap-2">
          <p class="text-sm text-muted-foreground">
            {inviteQuery.data.inviterFirstName}
            invited you to join their workspace
          </p>
        </div>
      {/if}

      <div class="flex w-full flex-col gap-3">
        <Button
          class="w-full bg-brand-600 text-white transition-colors hover:bg-brand-700"
          onclick={handleJoin}
          disabled={joinWorkspaceMutation.isPending}
          >Join workspace</Button
        >

        <div class="flex flex-row items-center justify-center gap-2 text-sm text-muted-foreground">
          <button
            type="button"
            class="m-2 flex flex-row items-center justify-center gap-2 rounded-md p-1 hover:bg-accent"
            onclick={signOut}
          >
            <ArrowLeftIcon class="size-4" />
            not {authQuery.data?.user?.email}?
          </button>
        </div>
      </div>
    </div>
  </div>
</div>
