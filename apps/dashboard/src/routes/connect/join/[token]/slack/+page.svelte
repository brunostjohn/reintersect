<script lang="ts">
  import type { PageProps } from "./$types";
  import JoinInvalid from "@reintersect/connect-svelte/components/JoinInvalid";
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants } from "@reintersect/ui";
  import { createMutation, createQuery } from "@tanstack/svelte-query";
  import { Effect, Option } from "effect";
  import ChannelPicker from "$lib/components/connect/join/ChannelPicker.svelte";
  import ChannelPickerDone from "$lib/components/connect/join/ChannelPickerDone.svelte";
  import { useJoinPicker } from "$lib/components/connect/join/joinPicker.svelte";
  import { APIClient, eq } from "$lib/effect";

  const { data }: PageProps = $props();

  const nonce = $derived(Option.getOrUndefined(data.installNonce));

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

  const picker = useJoinPicker({
    provider: "slack",
    token: () => data.token,
    nonce: () => nonce,
    sessionFailures: () => [channelsQuery.error],
    theirWorkspace: () => channelsQuery.data?.installation.slackTeamName,
  });

  const loadError = $derived(
    channelsQuery.isError
      ? picker.failureLine(channelsQuery.error, m.connect_join_picker_load_failed)
      : undefined,
  );
  const chooseError = $derived(
    choose.isError
      ? picker.failureLine(choose.error, m.connect_join_picker_choose_failed)
      : undefined,
  );
</script>

{#snippet openInvite()}
  <a href={picker.inviteHref} class={buttonVariants({ variant: "outline" })}>
    {m.connect_join_open_invite()}
  </a>
{/snippet}

{#if picker.sessionExpired}
  <JoinInvalid {...picker.timedOut} action={openInvite} />
{:else if choose.data}
  <ChannelPickerDone chosen={choose.data} place={{ provider: "slack" }} />
{:else if picker.closedCopy}
  <JoinInvalid {...picker.closedCopy} />
{:else}
  <ChannelPicker
    installation={channelsQuery.data?.installation}
    channels={channelsQuery.data?.channels}
    context={picker.context}
    {loadError}
    choosing={choose.isPending}
    {chooseError}
    onretry={() => void channelsQuery.refetch()}
    onchoose={(channelId) => choose.mutate(channelId)}
  />
{/if}
