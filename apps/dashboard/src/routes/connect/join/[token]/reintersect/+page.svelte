<script lang="ts">
  import type { ReintersectViewer } from "$lib/components/connect/join/types";
  import type { PageProps } from "./$types";
  import JoinInvalid from "@reintersect/connect-svelte/components/JoinInvalid";
  import JoinPage from "@reintersect/connect-svelte/components/JoinPage";
  import {
    joinInvalidCopy,
    resolveInviterAvatar,
    withoutJoinLandingArrival,
  } from "@reintersect/connect-svelte/join";
  import { m } from "@reintersect/copy/messages";
  import { connectJoinUrl } from "@reintersect/effect/schema/permalinkUrls";
  import { createMutation, createQuery } from "@tanstack/svelte-query";
  import { Effect, Option } from "effect";
  import { goto, replaceState } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import { CONNECT_INVITE_PARAM } from "$lib/analytics/bearerUrls";
  import { ConnectRPCClient } from "$lib/components/connect/connectRpc";
  import { inviteInvalidReason, joinFailureLine } from "$lib/components/connect/join/joinErrors";
  import ReintersectJoin from "$lib/components/connect/join/ReintersectJoin.svelte";
  import { API_URL, SHARE_URL } from "$lib/constants";
  import { APIClient, eq } from "$lib/effect";
  import { useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  const inviteQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["connectInvite", data.token],
      retry: false,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* APIClient;

        const invite = yield* client.ConnectInvite.getConnectInvite({
          path: { token: data.token },
        });

        return resolveInviterAvatar(invite, API_URL);
      }),
    }),
  );

  const viewerQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["connectJoinViewer"],
      retry: false,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* APIClient;

        return yield* client.User.getAuthData().pipe(
          Effect.map((authData): ReintersectViewer | null =>
            authData._tag === "Full" ? { workspaceName: authData.org.name } : null,
          ),
          Effect.catchTags({
            BetterAuthError: () => Effect.succeed(null),
            GenericError: () => Effect.succeed(null),
            UnauthorizedError: () => Effect.succeed(null),
          }),
        );
      }),
    }),
  );

  const accept = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["connect", "acceptInvite"],
      mutationFn: (circleName: string) =>
        Effect.gen(function* () {
          const client = yield* ConnectRPCClient;

          return yield* client.AcceptConnectInvite({ token: data.token, circleName });
        }).pipe(Effect.provide(ConnectRPCClient.Default)),
      onSuccess: ({ slug }) => void goto(resolve("/(app)/circles/[slug]", { slug })),
      onError: (error) => {
        if (Option.isSome(inviteInvalidReason(error))) void inviteQuery.refetch();
      },
    }),
  );

  const openInvite = $derived(inviteQuery.data?._tag === "open" ? inviteQuery.data : undefined);

  const invalidCopy = $derived(
    inviteQuery.data?._tag === "closed"
      ? joinInvalidCopy({ reason: inviteQuery.data.reason, parties: inviteQuery.data })
      : Option.getOrUndefined(
          Option.map(inviteInvalidReason(inviteQuery.error), () =>
            joinInvalidCopy({ reason: "unknown" }),
          ),
        ),
  );

  const acceptError = $derived(
    accept.isError
      ? joinFailureLine({
          error: accept.error,
          fallback: m.connect_join_reintersect_failed,
          alreadyConnected: m.connect_join_reintersect_already_connected,
        })
      : undefined,
  );

  const viewer = $derived(viewerQuery.isError ? null : viewerQuery.data);

  const signInHref = $derived(
    `${resolve("/auth")}?${new URLSearchParams({ [CONNECT_INVITE_PARAM]: data.token }).toString()}`,
  );
  const landingHref = $derived(connectJoinUrl({ shareUrl: SHARE_URL, token: data.token }));

  const reportedChoices = new Set<string>();

  $effect(() => {
    const connectionId = openInvite?.connectionId;

    if (!(data.fromLanding && connectionId) || reportedChoices.has(connectionId)) return;

    reportedChoices.add(connectionId);
    analytics.capture("connect_join_path_chosen", {
      target_connection_id: connectionId,
      path: "reintersect",
    });
    replaceState(withoutJoinLandingArrival(page.url), page.state);
  });

  useTitle((titleStore) => {
    titleStore.title = inviteQuery.data
      ? m.connect_join_page_title({ workspace: inviteQuery.data.hostWorkspaceName })
      : m.connect_join_page_title_generic();
  });
</script>

{#if invalidCopy}
  <JoinInvalid {...invalidCopy} />
{:else}
  <JoinPage
    invite={openInvite}
    loadFailed={inviteQuery.isError}
    onretry={() => void inviteQuery.refetch()}
  >
    {#snippet actions(invite)}
      <ReintersectJoin
        {viewer}
        defaultCircleName={invite.circleName}
        {signInHref}
        accepting={accept.isPending}
        accepted={accept.isSuccess}
        error={acceptError}
        backHref={landingHref}
        onaccept={(circleName) => accept.mutate(circleName)}
      />
    {/snippet}
  </JoinPage>
{/if}
