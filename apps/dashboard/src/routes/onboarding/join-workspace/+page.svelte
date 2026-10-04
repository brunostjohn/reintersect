<script lang="ts">
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import OrgAvatarWrapper from "@reintersect/ui/components/OrgAvatarWrapper";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { Effect, Option } from "effect";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { auth } from "$lib/authClient";
  import { BrandHeader } from "$lib/components";
  import { ONBOARDING_FINISH_PATH_STORAGE_KEY } from "$lib/components/onboarding";
  import { eq, InviteRPCClient, WorkspaceRPCClient } from "$lib/effect";
  import { BetterAuthClientError } from "$lib/effect/errors";
  import { useTitle } from "$lib/hooks";
  import { createLogoutMutation } from "$lib/logout";
  import { dev, wrapApollo } from "$lib/utils";

  const pendingInviteStorageKey = "reintersect::pendingInviteId";

  const qc = useQueryClient();
  const logoutMutation = createLogoutMutation();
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

  const orgLogo = $derived(inviteQuery.data ? Option.getOrNull(inviteQuery.data.orgProfile) : null);
  const orgLogoSrcset = $derived(
    buildAvatarSrcset({
      image: orgLogo,
      imageTransformedAt: inviteQuery.data?.orgImageTransformedAt,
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
    titleStore.title = m.onboarding_join_workspace_page_title();
  });

  const signOut = () => {
    localStorage.removeItem(pendingInviteStorageKey);
    logoutMutation.mutate();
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

        yield* Effect.sync(() =>
          Option.match(Option.fromNullable(acceptInviteResult.landingPath), {
            onNone: () => sessionStorage.removeItem(ONBOARDING_FINISH_PATH_STORAGE_KEY),
            onSome: (path) => sessionStorage.setItem(ONBOARDING_FINISH_PATH_STORAGE_KEY, path),
          }),
        );

        return acceptInviteResult;
      }),
      onSuccess: async () => {
        localStorage.removeItem(pendingInviteStorageKey);
        await qc.invalidateQueries({ queryKey: ["authContext"] });
        await qc.refetchQueries({ queryKey: ["authContext"] });
        await goto(resolve("/onboarding/plan"));
      },
      onError: (e) => {
        captureException(e);
        toast.error(m.onboarding_join_failed());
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
</script>

<div class="align-center flex min-h-full w-full flex-row justify-center gap-4">
  <div class="min-w-md my-auto flex w-full max-w-sm flex-col gap-6 pb-24">
    <div class="flex flex-col items-center gap-6 text-center">
      <BrandHeader description={m.onboarding_join_workspace_description()} />

      <div class="mx-auto flex w-fit items-center gap-2" data-testid="joinWorkspaceOrg">
        <OrgAvatarWrapper
          src={wrapApollo(orgLogo)}
          srcset={orgLogoSrcset}
          sizes="32px"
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
            {m.onboarding_join_workspace_invited_by({
              inviterName: inviteQuery.data.inviterFirstName,
            })}
          </p>
        </div>
      {/if}

      <div class="flex w-full flex-col gap-3">
        <Button
          class="w-full bg-brand-600 text-white transition-colors hover:bg-brand-700"
          onclick={handleJoin}
          disabled={joinWorkspaceMutation.isPending || logoutMutation.isPending}
          >{m.onboarding_join_workspace_join()}</Button
        >

        <div class="flex flex-row items-center justify-center gap-2 text-sm text-muted-foreground">
          <button
            type="button"
            class="m-2 flex flex-row items-center justify-center gap-2 rounded-md p-1 hover:bg-accent"
            onclick={signOut}
            disabled={logoutMutation.isPending || joinWorkspaceMutation.isPending}
          >
            <ArrowLeftIcon class="size-4" />
            {#if logoutMutation.isPending}
              {m.common_status_signing_out()}
            {:else}
              {m.onboarding_use_different_account()}
            {/if}
          </button>
        </div>
      </div>
    </div>
  </div>
</div>
