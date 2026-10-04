<script lang="ts">
  import type { ConnectPeerIdentity } from "./connectIdentity";
  import { m } from "@reintersect/copy/messages";
  import * as HoverCard from "@reintersect/ui/components/HoverCard";
  import * as Popover from "@reintersect/ui/components/Popover";
  import ReintersectMark from "@reintersect/ui/components/ReintersectMark";
  import { IsPhone } from "@reintersect/ui/isMobile";
  import ConnectPeerLogo from "./ConnectPeerLogo.svelte";
  import { CONNECT_CHIP_CLASS, CONNECT_CHIP_INTERACTIVE_CLASS } from "./connectChip";
  import { useConnectHydration } from "./connectHydration.svelte";
  import SlackGlyph from "./SlackGlyph.svelte";

  interface Props {
    counterpart: ConnectPeerIdentity;
    ownPeerId: string;
    peers: ReadonlyArray<ConnectPeerIdentity>;
    status?: "connected" | "paused" | "disconnected";
    class?: string;
  }

  const { counterpart, ownPeerId, peers, status = "connected", class: className }: Props = $props();

  const hydration = useConnectHydration();
  const isPhone = new IsPhone();

  const phone = $derived(hydration.current && isPhone.current);
  const rule = $derived(
    counterpart.kind === "slack"
      ? m.connect_sidebar_header_rule()
      : m.connect_sidebar_header_rule_reintersect(),
  );
  const label = $derived.by(() => {
    if (status === "paused") return m.connect_sidebar_paused();
    if (status === "disconnected") return m.connect_sidebar_disconnected();

    return m.connect_sidebar_header_connected();
  });
  const contentClass = "w-72 max-w-[calc(100vw-2rem)] p-3";
</script>

{#snippet kindGlyph(kind: ConnectPeerIdentity["kind"])}
  {#if kind === "slack"}
    <SlackGlyph class="size-3 shrink-0" />
  {:else}
    <ReintersectMark class="size-3 shrink-0" />
  {/if}
{/snippet}

{#snippet chip(props: Record<string, unknown>)}
  <button
    {...props}
    type="button"
    class={[CONNECT_CHIP_CLASS, CONNECT_CHIP_INTERACTIVE_CLASS, className]}
  >
    {@render kindGlyph(counterpart.kind)}
    <span class="truncate">{label}</span>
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
              <span class="truncate">
                {peer.kind === "slack"
                  ? m.connect_sidebar_peer_kind_slack()
                  : m.connect_sidebar_peer_kind_reintersect()}
              </span>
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
  <p class="mt-3 border-t border-border pt-3 text-xs leading-5 text-muted-foreground">{rule}</p>
{/snippet}

{#if status === "disconnected"}
  <span class={[CONNECT_CHIP_CLASS, className]}>
    {@render kindGlyph(counterpart.kind)}
    <span class="truncate">{label}</span>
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
