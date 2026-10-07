<script lang="ts">
  import type { DiscordChannelChoice } from "$lib/components/connect/join/types";
  import type { PageProps } from "./$types";
  import JoinInvalid from "@reintersect/connect-svelte/components/JoinInvalid";
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants } from "@reintersect/ui";
  import { createMutation, createQuery } from "@tanstack/svelte-query";
  import { Duration, Effect, Option } from "effect";
  import ChannelPickerDone from "$lib/components/connect/join/ChannelPickerDone.svelte";
  import DiscordChannelPicker from "$lib/components/connect/join/DiscordChannelPicker.svelte";
  import { useJoinPicker } from "$lib/components/connect/join/joinPicker.svelte";
  import { APIClient, eq } from "$lib/effect";

  const { data }: PageProps = $props();

  const CHANNELS_STALE = Duration.seconds(10);

  const nonce = $derived(Option.getOrUndefined(data.installNonce));

  const channelsQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["connectDiscordChannels", nonce],
      enabled: nonce !== undefined,
      retry: false,
      staleTime: Duration.toMillis(CHANNELS_STALE),
      refetchOnWindowFocus: true,
      refetchOnReconnect: false,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* APIClient;

        return yield* client.ConnectDiscordPublic.listConnectDiscordChannels({
          path: { nonce: nonce ?? "" },
        });
      }),
    }),
  );

  const choose = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["connect", "chooseDiscordChannel"],
      mutationFn: ({ channelId, defaultTagId }: DiscordChannelChoice) =>
        Effect.gen(function* () {
          const client = yield* APIClient;

          return yield* client.ConnectDiscordPublic.chooseConnectDiscordChannel({
            path: { nonce: nonce ?? "" },
            payload: { channelId, defaultTagId },
          });
        }),
    }),
  );

  const picker = useJoinPicker({
    provider: "discord",
    token: () => data.token,
    nonce: () => nonce,
    sessionFailures: () => [channelsQuery.error, choose.error],
    theirWorkspace: () => channelsQuery.data?.installation.guildName,
  });

  const loadError = $derived(
    channelsQuery.isError && !channelsQuery.data
      ? picker.failureLine(channelsQuery.error, m.connect_join_picker_load_failed)
      : undefined,
  );
  const refreshError = $derived(
    channelsQuery.isError && channelsQuery.data
      ? picker.failureLine(channelsQuery.error, m.connect_discord_picker_refresh_failed)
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
{:else if choose.data && choose.variables}
  <ChannelPickerDone
    chosen={choose.data}
    place={{ provider: "discord", kind: choose.variables.kind }}
  />
{:else if picker.closedCopy}
  <JoinInvalid {...picker.closedCopy} />
{:else}
  <DiscordChannelPicker
    installation={channelsQuery.data?.installation}
    categories={channelsQuery.data?.categories}
    context={picker.context}
    {loadError}
    refreshing={channelsQuery.isRefetching}
    {refreshError}
    choosing={choose.isPending}
    {chooseError}
    onretry={() => void channelsQuery.refetch()}
    onchoose={(choice) => choose.mutate(choice)}
  />
{/if}
