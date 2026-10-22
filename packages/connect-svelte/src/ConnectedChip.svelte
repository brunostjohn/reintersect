<script lang="ts">
  import type { ConnectPeerIdentity } from "./connectIdentity";
  import UsersRound from "@lucide/svelte/icons/users-round";
  import { m } from "@reintersect/copy/messages";
  import { isConnectChatProvider, liveChatPeerProvider } from "@reintersect/effect/schema/connect";
  import * as HoverCard from "@reintersect/ui/components/HoverCard";
  import * as Popover from "@reintersect/ui/components/Popover";
  import ReintersectMark from "@reintersect/ui/components/ReintersectMark";
  import { IsPhone } from "@reintersect/ui/isMobile";
  import { cn } from "@reintersect/ui/utils";
  import { Match, Option } from "effect";
  import ChatPeerGlyph from "./ChatPeerGlyph.svelte";
  import ConnectPeerLogo from "./ConnectPeerLogo.svelte";
  import { CONNECT_CHIP_CLASS, CONNECT_CHIP_INTERACTIVE_CLASS } from "./connectChip";
  import { useConnectHydration } from "./connectHydration.svelte";

  interface Props {
    counterpart: ConnectPeerIdentity;
    ownPeerId: string;
    peers: ReadonlyArray<ConnectPeerIdentity>;
    status?: "connected" | "paused" | "disconnected";
    rosterCount?: number;
    compact?: boolean;
    class?: string;
  }

  const {
    counterpart,
    ownPeerId,
    peers,
    status = "connected",
    rosterCount = 0,
    compact = false,
    class: className,
  }: Props = $props();

  const hydration = useConnectHydration();
  const isPhone = new IsPhone();

  const phone = $derived(hydration.current && isPhone.current);
  const rule = $derived(
    Match.value(counterpart.kind).pipe(
      Match.when("slack", () => m.connect_sidebar_header_rule()),
      Match.when("discord", () => m.connect_sidebar_header_rule_discord()),
      Match.when("reintersect", () => m.connect_sidebar_header_rule_reintersect()),
      Match.exhaustive,
    ),
  );
  const label = $derived.by(() => {
    if (status === "paused") return m.connect_sidebar_paused();
    if (status === "disconnected") return m.connect_sidebar_disconnected();

    return m.connect_sidebar_header_connected();
  });
  const contentClass = "w-72 max-w-[calc(100vw-2rem)] p-3";
  const rosterLine = $derived(
    liveChatPeerProvider(peers).pipe(
      Option.filter(() => rosterCount > 0),
      Option.map((provider) =>
        Match.value(provider).pipe(
          Match.when("discord", () =>
            m.connect_roster_header_count_discord({ count: rosterCount }),
          ),
          Match.when("slack", () => m.connect_roster_header_count_slack({ count: rosterCount })),
          Match.exhaustive,
        ),
      ),
      Option.getOrUndefined,
    ),
  );

  const kindLabel = (kind: ConnectPeerIdentity["kind"]) =>
    Match.value(kind).pipe(
      Match.when("slack", () => m.connect_sidebar_peer_kind_slack()),
      Match.when("discord", () => m.connect_sidebar_peer_kind_discord()),
      Match.when("reintersect", () => m.connect_sidebar_peer_kind_reintersect()),
      Match.exhaustive,
    );
</script>

{#snippet kindGlyph(kind: ConnectPeerIdentity["kind"])}
  {#if isConnectChatProvider(kind)}
    <ChatPeerGlyph provider={kind} class="size-3 shrink-0" />
  {:else}
    <ReintersectMark class="size-3 shrink-0" />
  {/if}
{/snippet}

{#snippet chip(props: Record<string, unknown>)}
  <button
    {...props}
    type="button"
    class={cn(
      CONNECT_CHIP_CLASS,
      CONNECT_CHIP_INTERACTIVE_CLASS,
      compact && "size-8 justify-start rounded-md border-0 p-0 [&>svg]:size-4",
      className,
    )}
  >
    {@render kindGlyph(counterpart.kind)}
    {#if compact}
      <span class="sr-only">{kindLabel(counterpart.kind)} · {label}</span>
    {:else}
      <span class="truncate">{label}</span>
    {/if}
  </button>
{/snippet}

{#snippet details()}
  <ul class="flex flex-col gap-2.5" aria-label={m.connect_sidebar_header_peers_aria()}>
    {#each peers as peer (peer.id)}
      <li class="flex min-w-0 items-center gap-2.5">
        <ConnectPeerLogo
          id={peer.id}
          organizationId={peer.organizationId}
          name={peer.displayName}
          avatarUrl={peer.avatarUrl}
          class="size-7"
          fallbackClass="text-xs"
        />
        <div class="flex min-w-0 flex-col gap-0.5">
          <span class="truncate text-sm font-medium leading-5 text-foreground"
            >{peer.displayName}</span
          >
          <span class="flex min-w-0 items-center gap-1 text-xs leading-4 text-muted-foreground">
            {#if peer.id === ownPeerId}
              {m.connect_sidebar_peer_this_workspace()}
            {:else}
              {@render kindGlyph(peer.kind)}
              <span class="truncate">{kindLabel(peer.kind)}</span>
              {#if peer.status === "paused"}
                <span aria-hidden="true">·</span>
                <span class="shrink-0">{m.connect_sidebar_paused()}</span>
              {/if}
            {/if}
          </span>
        </div>
      </li>
    {/each}
  </ul>
  {#if rosterLine}
    <p class="mt-2.5 flex min-w-0 items-center gap-2.5 text-xs leading-4 text-muted-foreground">
      <span class="flex w-7 shrink-0 justify-center" aria-hidden="true">
        <UsersRound class="size-3.5" />
      </span>
      <span class="truncate tabular-nums">{rosterLine}</span>
    </p>
  {/if}
  <p class="mt-3 border-t border-border pt-3 text-xs leading-5 text-muted-foreground">{rule}</p>
{/snippet}

{#if status === "disconnected"}
  <span
    class={cn(
      CONNECT_CHIP_CLASS,
      compact && "size-8 justify-start rounded-md border-0 p-0 [&>svg]:size-4",
      className,
    )}
  >
    {@render kindGlyph(counterpart.kind)}
    {#if compact}
      <span class="sr-only">{kindLabel(counterpart.kind)} · {label}</span>
    {:else}
      <span class="truncate">{label}</span>
    {/if}
  </span>
{:else if phone}
  <Popover.Root>
    <Popover.Trigger>
      {#snippet child({ props })}
        {@render chip(props)}
      {/snippet}
    </Popover.Trigger>
    <Popover.Content class={contentClass} align="start" sideOffset={6}>
      {@render details()}
    </Popover.Content>
  </Popover.Root>
{:else}
  <HoverCard.Root openDelay={300} closeDelay={120}>
    <HoverCard.Trigger>
      {#snippet child({ props })}
        {@render chip(props)}
      {/snippet}
    </HoverCard.Trigger>
    <HoverCard.Content class={contentClass} align="start" sideOffset={6}>
      {@render details()}
    </HoverCard.Content>
  </HoverCard.Root>
{/if}
