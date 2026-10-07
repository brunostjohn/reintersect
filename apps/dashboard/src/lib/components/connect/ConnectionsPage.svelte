<script lang="ts">
  import type { ConnectSettingsOwnPeer, ConnectSettingsPeer } from "./types";
  import Plus from "@lucide/svelte/icons/plus";
  import { chatPeerProvider } from "@reintersect/connect-svelte/connectIdentity";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { createMutation } from "@tanstack/svelte-query";
  import { Array, Effect, Option } from "effect";
  import { watch } from "runed";
  import { toast } from "svelte-sonner";
  import { analytics } from "$lib/analytics";
  import CircleSettingsPage from "$lib/components/ui/settings/parts/circle/CircleSettingsPage.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { eq } from "$lib/effect";
  import ConnectDialog from "./ConnectDialog.svelte";
  import { ConnectRPCClient } from "./connectRpc";
  import DisconnectDialog from "./DisconnectDialog.svelte";
  import PeerRow from "./PeerRow.svelte";
  import ReadOnlyLinkSection from "./ReadOnlyLinkSection.svelte";
  import { useOfferedChatPaths } from "./useOfferedChatPaths.svelte";

  interface Props {
    slug: string;
    connectRequested?: boolean;
    onconnectclose?: () => void;
  }

  const { slug, connectRequested = false, onconnectclose }: Props = $props();

  const SKELETON_ROWS = ["first", "second"];

  const circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug }));
  const teamId = $derived(circleQuery.current?.id);
  const connectionQuery = useZeroQuery(() =>
    teamId === undefined ? undefined : queries.connect.forCircle({ teamId }),
  );
  const offered = useOfferedChatPaths(() => teamId);

  let dialogOpen = $state(false);
  let disconnectOpen = $state(false);
  let disconnectTarget = $state.raw<ConnectSettingsPeer | null>(null);

  const own = $derived<ConnectSettingsOwnPeer | undefined>(connectionQuery.current);
  const view = $derived.by(() => {
    if (connectionQuery.error) return "error";
    if (own) return "connected";
    if (connectionQuery.notFound) return "empty";

    return "loading";
  });
  const isHost = $derived(own?.role === "host");
  const canConnect = $derived(view === "empty" || isHost);
  const peers = $derived(Array.filter(own?.connection?.peers ?? [], (peer) => peer.id !== own?.id));
  const chatProvider = $derived(Option.getOrUndefined(chatPeerProvider(peers)));
  const connectOpen = $derived((dialogOpen || connectRequested) && canConnect);

  const retry = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["connect", "retryDeliveries"],
      mutationFn: ({ connectionId, id }: ConnectSettingsPeer) =>
        Effect.gen(function* () {
          const client = yield* ConnectRPCClient;

          return yield* client.RetryDeliveries({ connectionId, peerId: id });
        }).pipe(Effect.provide(ConnectRPCClient.Default)),
      onSuccess: ({ retried }) => {
        toast.success(
          retried > 0
            ? m.connect_settings_retry_started({ count: retried })
            : m.connect_settings_retry_nothing(),
        );
      },
      onError: () => {
        toast.error(m.connect_settings_retry_failed());
      },
    }),
  );

  const openDisconnect = (peer: ConnectSettingsPeer) => {
    disconnectTarget = peer;
    disconnectOpen = true;
  };

  watch(
    () => view === "empty",
    (empty) => {
      if (empty) analytics.capture("empty_state_shown", { kind: "connections" });
    },
  );
</script>

<CircleSettingsPage
  {slug}
  title={m.connect_settings_title()}
  description={offered.copy.description()}
>
  <div class="space-y-6">
    {#if canConnect && teamId !== undefined}
      <Button
        class="w-full bg-brand-600 text-white shadow-sm hover:bg-brand-700 sm:w-auto"
        onclick={() => (dialogOpen = true)}
      >
        <Plus />
        {offered.copy.connectAction()}
      </Button>
    {/if}

    {#if view === "error"}
      <div
        class="flex min-h-40 items-center justify-center rounded-xl border border-muted-foreground/20 px-4 text-center"
      >
        <p class="text-sm text-muted-foreground" role="alert">
          {m.connect_settings_load_failed()}
        </p>
      </div>
    {:else if view === "loading"}
      <div
        class="overflow-hidden rounded-xl border border-muted-foreground/20"
        role="status"
        aria-label={m.connect_settings_loading()}
        aria-busy="true"
      >
        {#each SKELETON_ROWS as row, index (row)}
          <div
            class={[
              "flex h-16 items-center gap-3 px-4 sm:px-5",
              index > 0 && "border-t border-border/70",
            ]}
          >
            <Skeleton class="size-8 shrink-0 rounded-md" />
            <div class="min-w-0 flex-1 space-y-1.5">
              <Skeleton class="h-3.5 w-32" />
              <Skeleton class="h-3 w-48 max-w-[50vw]" />
            </div>
            <Skeleton class="h-5 w-16 shrink-0 rounded-full" />
          </div>
        {/each}
      </div>
    {:else if view === "empty"}
      <div class="rounded-xl border border-dashed border-muted-foreground/30 px-4 py-8 text-center">
        <p class="text-sm font-medium">{m.connect_settings_empty_title()}</p>
        <p class="mx-auto mt-1 max-w-sm text-[13px] text-muted-foreground">
          {offered.copy.emptyBody()}
        </p>
      </div>
    {:else if own}
      {#if peers.length === 0}
        <div class="rounded-xl border border-muted-foreground/20 px-4 py-4 sm:px-5">
          <p class="text-[13px] text-muted-foreground" role="status">
            {m.connect_settings_waiting()}
          </p>
        </div>
      {:else}
        <ul
          aria-label={m.connect_settings_peers_label()}
          class="divide-y divide-border/70 overflow-hidden rounded-xl border border-muted-foreground/20"
        >
          {#each peers as peer (peer.id)}
            <PeerRow
              {peer}
              manageable={isHost && peer.role === "peer"}
              ondisconnect={openDisconnect}
              onretry={(target) => retry.mutate(target)}
            />
          {/each}
        </ul>
      {/if}

      {#if isHost && chatProvider}
        <ReadOnlyLinkSection connectionId={own.connectionId} provider={chatProvider} />
      {/if}
    {/if}
  </div>
</CircleSettingsPage>

{#if teamId !== undefined}
  <ConnectDialog
    open={connectOpen}
    {teamId}
    connectionId={isHost ? own?.connectionId : undefined}
    onOpenChange={(open) => {
      dialogOpen = open;
      if (!open) onconnectclose?.();
    }}
  />
{/if}

{#if disconnectTarget}
  <DisconnectDialog
    open={disconnectOpen}
    peer={disconnectTarget}
    onOpenChange={(open) => {
      disconnectOpen = open;
    }}
  />
{/if}
