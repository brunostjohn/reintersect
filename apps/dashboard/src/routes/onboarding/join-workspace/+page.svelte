<script lang="ts">
  import { Avatar, Button } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, createQuery } from "@tanstack/svelte-query";
  import { Effect, Option } from "effect";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { auth } from "$lib/authClient";
  import { LogoOnly } from "$lib/components";
  import { eq, InviteRPCClient, WorkspaceRPCClient } from "$lib/effect";
  import { BetterAuthClientError } from "$lib/effect/errors";
  import { useTitle } from "$lib/hooks";
  import { dev } from "$lib/utils";

  const inviteId =
    page.state.inviteId ?? window.localStorage.getItem("reintersect::pendingInviteId");

  const inviteQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["invite", inviteId],
      queryFn: Effect.fnUntraced(function* () {
        const rpc = yield* WorkspaceRPCClient;

        return yield* rpc.WorkspaceGetInvite({ id: inviteId as string });
      }),
    }),
  );

  onMount(() => {
    if (!(inviteId || dev)) {
      goto(resolve("/"));
    }
  });

  useTitle((titleStore) => {
    titleStore.title = "Join workspace | Reintersect";
  });

  const handleCreateOwn = () => {
    window.localStorage.removeItem("reintersect::pendingInviteId");
    goto(resolve("/onboarding/workspace"));
  };

  const joinWorkspaceMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["joinWorkspace"],
      mutationFn: Effect.fnUntraced(function* (inviteId: string) {
        const client = yield* InviteRPCClient;

        const acceptInviteResult = yield* client.AcceptInvite({ id: inviteId });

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
      onSuccess: () => {
        window.localStorage.removeItem("reintersect::pendingInviteId");
        goto(resolve("/"));
      },
      onError: (e) => {
        captureException(e);
        toast.error("Failed to join workspace");
      },
    }),
  );

  const handleJoin = () => {
    joinWorkspaceMutation.mutate(inviteId as string);
  };
</script>

<div class="align-center flex h-full w-full flex-row justify-center gap-4">
  <div class="min-w-md my-auto flex w-full max-w-sm flex-col gap-6 pb-24">
    <div class="flex w-full flex-col">
      <div class="mb-8 flex flex-col items-center gap-2">
        <div class="flex flex-col items-center gap-2 font-medium">
          <div class="flex items-center justify-center rounded-md">
            <LogoOnly class="h-10 w-fit" />
          </div>
          <span class="sr-only">Reintersect</span>
        </div>
        <h1 class="text-xl font-bold">Reintersect</h1>
        <div class="text-center text-sm">We've got an invite for you.</div>
      </div>

      <div class="mb-4 flex flex-row justify-center gap-2">
        <Avatar.Root class="size-16">
          <Avatar.Image
            src={inviteQuery.data?.inviterProfile.pipe(Option.getOrNull)}
            class="size-16"
          />
          <Avatar.Fallback class="size-16 text-xl">
            {(inviteQuery.data?.inviterFirstName ?? "Someone").charAt(0).toUpperCase()}
            {(
              inviteQuery.data?.inviterLastName ?? "Someone"
            )
              .charAt(0)
              .toUpperCase()}
          </Avatar.Fallback>
        </Avatar.Root>
        <Avatar.Root class="size-16">
          <Avatar.Image src={inviteQuery.data?.orgProfile.pipe(Option.getOrNull)} class="size-16" />
          <Avatar.Fallback class="size-16 text-xl">
            {(inviteQuery.data?.orgName ?? "a workspace").slice(0, 1).toUpperCase()}
          </Avatar.Fallback>
        </Avatar.Root>
      </div>

      <div class="mb-6 flex flex-col gap-2">
        <div class="text-center text-sm">
          <p class="text-sm">
            <b>{inviteQuery.data?.inviterFirstName ?? "Someone"}</b>
            invited you to join
            <b>{inviteQuery.data?.orgName ?? "a workspace"}</b>
            on Reintersect.
          </p>
        </div>
      </div>

      <div class="flex w-full flex-col gap-2">
        <Button
          class="bg-brand-600 text-primary transition-colors hover:bg-brand-700"
          onclick={handleJoin}
          >Join {inviteQuery.data?.orgName ?? "their workspace"}</Button
        >
        <Button variant="ghost" onclick={handleCreateOwn}>Create my own</Button>
      </div>
    </div>
  </div>
</div>
