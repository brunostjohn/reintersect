<script lang="ts">
  import type {
    ConnectPeerIdentity,
    connectIdentity,
  } from "@reintersect/connect-svelte/connectIdentity";
  import ConnectPeerLogo from "@reintersect/connect-svelte/components/ConnectPeerLogo";
  import { m } from "@reintersect/copy/messages";
  import { Array, Match } from "effect";
  import AboutSection from "./AboutSection.svelte";

  interface Props {
    connection: ReturnType<typeof connectIdentity>;
  }

  const { connection }: Props = $props();

  const peers = $derived(Array.filter(connection.peers, ({ id }) => id !== connection.ownPeerId));

  const kindLabel = (kind: ConnectPeerIdentity["kind"]) =>
    Match.value(kind).pipe(
      Match.when("slack", () => m.connect_sidebar_peer_kind_slack()),
      Match.when("discord", () => m.connect_sidebar_peer_kind_discord()),
      Match.when("reintersect", () => m.connect_sidebar_peer_kind_reintersect()),
      Match.exhaustive,
    );

  const stateLabel = (peer: ConnectPeerIdentity) => {
    if (connection.readOnly) return m.connect_sidebar_disconnected();
    if (connection.paused || peer.status === "paused") return m.connect_sidebar_paused();

    return null;
  };
</script>

{#if peers.length > 0}
  <AboutSection name="connected" label={m.circle_about_section_connected()}>
    <ul class="flex flex-col">
      {#each peers as peer (peer.id)}
        {@const state = stateLabel(peer)}
        <li
          class="flex min-h-9 min-w-0 items-center gap-2.5 py-1.5"
          data-circle-about-peer={peer.kind}
        >
          <ConnectPeerLogo
            id={peer.id}
            organizationId={peer.organizationId}
            name={peer.displayName}
            avatarUrl={peer.avatarUrl}
            class="size-6 shrink-0"
            fallbackClass="text-[10px]"
          />
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-[13px] leading-5 text-foreground">{peer.displayName}</span>
            <span class="flex min-w-0 items-center gap-1 text-xs leading-4 text-muted-foreground">
              <span class="truncate">{kindLabel(peer.kind)}</span>
              {#if state}
                <span aria-hidden="true">·</span>
                <span class="shrink-0">{state}</span>
              {/if}
            </span>
          </span>
        </li>
      {/each}
    </ul>
  </AboutSection>
{/if}
