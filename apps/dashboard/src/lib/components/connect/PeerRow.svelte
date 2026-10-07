<script lang="ts">
  import type { ConnectSettingsPeer } from "./types";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import LinkIcon from "@lucide/svelte/icons/link";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import Unplug from "@lucide/svelte/icons/unplug";
  import ChatPeerGlyph from "@reintersect/connect-svelte/components/ChatPeerGlyph";
  import ConnectPeerLogo from "@reintersect/connect-svelte/components/ConnectPeerLogo";
  import { m } from "@reintersect/copy/messages";
  import { isConnectChatProvider } from "@reintersect/effect/schema";
  import { Button, cn, DropdownContextMenu, useTimestamp } from "@reintersect/ui";
  import { createQuery } from "@tanstack/svelte-query";
  import {
    connectKindLabel,
    connectStatusLabel,
    isLiveStatus,
    peerChannelLabel,
  } from "./peerLabels";
  import { copyReadOnlyLink, readOnlyLinkQueryOptions } from "./readOnlyLink";

  interface Props {
    peer: ConnectSettingsPeer;
    manageable: boolean;
    ondisconnect?: (peer: ConnectSettingsPeer) => void;
    onretry?: (peer: ConnectSettingsPeer) => void;
  }

  const { peer, manageable, ondisconnect, onretry }: Props = $props();

  const DATE_FORMAT = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  const live = $derived(isLiveStatus(peer.status));
  const statusDot = $derived.by(() => {
    if (peer.status === "active") return "bg-emerald-500";
    if (peer.status === "paused" || peer.status === "invited") return "bg-amber-500";

    return "bg-muted-foreground/60";
  });
  const connectedOn = $derived(
    m.connect_settings_connected_on({ date: DATE_FORMAT.format(peer.joinedAt ?? peer.createdAt) }),
  );
  const lastActive = $derived(new Date(peer.updatedAt));
  const lastActiveTimestamp = useTimestamp(() => ({ time: lastActive }));

  const chatProvider = $derived(isConnectChatProvider(peer.kind) ? peer.kind : undefined);
  const channel = $derived(peerChannelLabel(peer));
  const offersReadOnlyLink = $derived(manageable && chatProvider !== undefined);
  const readOnlyLink = createQuery(() =>
    readOnlyLinkQueryOptions({ connectionId: peer.connectionId, enabled: offersReadOnlyLink }),
  );
  const readOnlyUrl = $derived(readOnlyLink.data?.readOnlyUrl);
</script>

<li class="@container">
  <DropdownContextMenu.Root>
    <DropdownContextMenu.Area disabled={!manageable}>
      <div class="flex items-center gap-3 px-4 py-3 sm:px-5">
        <ConnectPeerLogo
          id={peer.id}
          organizationId={peer.organizationId}
          name={peer.displayName}
          avatarUrl={peer.avatarUrl}
          class={cn("size-8", !live && "opacity-60")}
          fallbackClass="text-xs"
        />

        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <p class="truncate text-sm font-medium">{peer.displayName}</p>
          <p
            class="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] text-muted-foreground"
          >
            <span class="inline-flex items-center gap-1">
              {#if chatProvider}
                <ChatPeerGlyph provider={chatProvider} class="size-3.5 shrink-0" />
              {/if}
              {connectKindLabel(peer.kind)}
            </span>
            {#if channel}
              <span aria-hidden="true">·</span>
              <span class="min-w-0 max-w-full truncate" title={channel}>{channel}</span>
            {/if}
            <span aria-hidden="true">·</span>
            <span class="whitespace-nowrap">{connectedOn}</span>
            {#if live}
              <span aria-hidden="true">·</span>
              <time
                class="whitespace-nowrap"
                datetime={lastActive.toISOString()}
                title={lastActive.toLocaleString()}
              >
                {m.connect_settings_last_active({ time: lastActiveTimestamp.time })}
              </time>
            {/if}
          </p>
        </div>

        <span
          class="inline-flex shrink-0 items-center gap-1.5 rounded-full border bg-background/40 px-2.5 py-0.5 text-xs font-medium"
        >
          <span class={["size-2 rounded-full", statusDot]}></span>
          {connectStatusLabel(peer.status)}
        </span>

        {#if manageable}
          <DropdownContextMenu.Button>
            {#snippet child({ props })}
              <Button
                {...props}
                variant="ghost"
                size="icon"
                class="size-8 shrink-0 text-muted-foreground"
                aria-label={m.common_a11y_actions_for({ name: peer.displayName })}
              >
                <Ellipsis class="size-4" />
              </Button>
            {/snippet}
          </DropdownContextMenu.Button>
        {/if}
      </div>
    </DropdownContextMenu.Area>

    {#if manageable}
      <DropdownContextMenu.Content dropdownAlign="end">
        {#if offersReadOnlyLink}
          <DropdownContextMenu.Item
            disabled={readOnlyUrl === undefined}
            onSelect={() => {
              if (readOnlyUrl !== undefined) void copyReadOnlyLink(readOnlyUrl);
            }}
          >
            <LinkIcon class="mr-2 size-4" />
            <span>{m.connect_settings_menu_copy_read_only()}</span>
          </DropdownContextMenu.Item>
        {/if}
        <DropdownContextMenu.Item onSelect={() => onretry?.(peer)}>
          <RefreshCw class="mr-2 size-4" />
          <span>{m.connect_settings_menu_retry()}</span>
        </DropdownContextMenu.Item>
        <DropdownContextMenu.Separator />
        <DropdownContextMenu.Item
          disabled={!live}
          destructive
          onSelect={() => ondisconnect?.(peer)}
        >
          <Unplug class="mr-2 size-4" />
          <span>{m.connect_settings_menu_disconnect()}</span>
        </DropdownContextMenu.Item>
      </DropdownContextMenu.Content>
    {/if}
  </DropdownContextMenu.Root>
</li>
