<script lang="ts">
  import type { PageProps } from "./$types";
  import JoinInvalid from "@reintersect/connect-svelte/components/JoinInvalid";
  import {
    JOIN_SLACK_TIMED_OUT_COPY,
    joinInvalidCopy,
    resolveInviterAvatar,
  } from "@reintersect/connect-svelte/join";
  import { m } from "@reintersect/copy/messages";
  import { connectJoinUrl } from "@reintersect/effect/schema/permalinkUrls";
  import { buttonVariants } from "@reintersect/ui";
  import { createMutation, createQuery } from "@tanstack/svelte-query";
  import { Effect, Option } from "effect";
  import { analytics } from "$lib/analytics";
  import ChannelPicker from "$lib/components/connect/join/ChannelPicker.svelte";
  import ChannelPickerDone from "$lib/components/connect/join/ChannelPickerDone.svelte";
  import { isSlackSessionExpired, joinFailureLine } from "$lib/components/connect/join/joinErrors";
  import { API_URL, SHARE_URL } from "$lib/constants";
  import { APIClient, eq } from "$lib/effect";
  import { useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  const nonce = $derived(Option.getOrUndefined(data.installNonce));
  const inviteHref = $derived(connectJoinUrl({ shareUrl: SHARE_URL, token: data.token }));

  const inviteQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["connectInvite", data.token],
      retry: false,
      refetchOnWindowFocus: false,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* APIClient;

        const invite = yield* client.ConnectInvite.getConnectInvite({
          path: { token: data.token },
        });

        return resolveInviterAvatar(invite, API_URL);
      }),
    }),
  );

  const channelsQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["connectSlackChannels", nonce],
      enabled: nonce !== undefined,
      retry: false,
      staleTime: Number.POSITIVE_INFINITY,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* APIClient;

        return yield* client.ConnectSlackPublic.listConnectSlackChannels({
          path: { nonce: nonce ?? "" },
        });
      }),
    }),
  );

  const choose = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["connect", "chooseSlackChannel"],
      mutationFn: (channelId: string) =>
        Effect.gen(function* () {
          const client = yield* APIClient;

          return yield* client.ConnectSlackPublic.chooseConnectSlackChannel({
            path: { nonce: nonce ?? "" },
            payload: { channelId },
          });
        }),
    }),
  );

  const loadError = $derived(
    channelsQuery.isError
      ? joinFailureLine({
          error: channelsQuery.error,
          fallback: m.connect_join_picker_load_failed,
          alreadyConnected: m.connect_join_slack_already_connected,
        })
      : undefined,
  );

  const chooseError = $derived(
    choose.isError
      ? joinFailureLine({
          error: choose.error,
          fallback: m.connect_join_picker_choose_failed,
          alreadyConnected: m.connect_join_slack_already_connected,
        })
      : undefined,
  );

  const sessionExpired = $derived(
    nonce === undefined || (channelsQuery.isError && isSlackSessionExpired(channelsQuery.error)),
  );

  const closedCopy = $derived(
    inviteQuery.data?._tag === "closed"
      ? joinInvalidCopy({ reason: inviteQuery.data.reason, parties: inviteQuery.data })
      : undefined,
  );

  const context = $derived.by(() => {
    const invite = inviteQuery.data;
    const installation = channelsQuery.data?.installation;

    if (invite?._tag !== "open" || !installation) return undefined;

    return m.connect_join_picker_context({
      theirWorkspace: installation.slackTeamName,
      circle: invite.circleName,
      workspace: invite.hostWorkspaceName,
    });
  });

  const reportedOpens = new Set<string>();

  $effect(() => {
    const invite = inviteQuery.data;
    const connectionId = invite?._tag === "open" ? invite.connectionId : undefined;

    if (!connectionId || reportedOpens.has(connectionId)) return;

    reportedOpens.add(connectionId);
    analytics.capture("connect_join_opened", {
      target_connection_id: connectionId,
      path: "picker",
    });
  });

  useTitle((titleStore) => {
    titleStore.title = m.connect_join_picker_page_title();
  });
</script>

{#snippet openInvite()}
  <a href={inviteHref} class={buttonVariants({ variant: "outline" })}>
    {m.connect_join_open_invite()}
  </a>
{/snippet}

{#if sessionExpired}
  <JoinInvalid {...JOIN_SLACK_TIMED_OUT_COPY} action={openInvite} />
{:else if choose.data}
  <ChannelPickerDone chosen={choose.data} />
{:else if closedCopy}
  <JoinInvalid {...closedCopy} />
{:else}
  <ChannelPicker
    installation={channelsQuery.data?.installation}
    channels={channelsQuery.data?.channels}
    {context}
    {loadError}
    choosing={choose.isPending}
    {chooseError}
    onretry={() => void channelsQuery.refetch()}
    onchoose={(channelId) => choose.mutate(channelId)}
  />
{/if}
