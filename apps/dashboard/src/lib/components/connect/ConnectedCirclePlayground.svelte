<script lang="ts">
  import type { ConnectPeerState } from "@reintersect/connect-svelte/connectIdentity";
  import type { Attachment } from "svelte/attachments";
  import Bell from "@lucide/svelte/icons/bell";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { Array, Option } from "effect";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import CircleHeaderIdentity from "$lib/components/teams/CircleHeaderIdentity.svelte";
  import ConnectedReadOnlyBanner from "./ConnectedReadOnlyBanner.svelte";
  import { useCircleConnection } from "./circleConnection.svelte";
  import {
    STORY_DISCONNECTED_CIRCLE,
    STORY_DISCORD_CIRCLE,
    STORY_HOST_GONE_CIRCLE,
    STORY_REINTERSECT_CIRCLE,
    STORY_SLACK_CIRCLE,
    type StoryConnectedCircle,
  } from "./connectStoryFixtures";

  interface Props {
    state?:
      | "slack"
      | "discord"
      | "discord-paused"
      | "discord-lapsed"
      | "discord-revoked"
      | "discord-long-names"
      | "reintersect"
      | "paused"
      | "disconnected"
      | "host-gone"
      | "revoked"
      | "long-names"
      | "not-connected"
      | "plain"
      | "loading"
      | "error";
    canManage?: boolean;
    section?: boolean;
    description?: string;
    guide?: boolean;
    compactConnection?: boolean;
  }

  const {
    state: variant = "slack",
    canManage = true,
    section = false,
    description,
    guide = false,
    compactConnection = false,
  }: Props = $props();

  const X_HEIGHT_CENTRE_EM = 0.09;

  const mapPeers = (
    source: StoryConnectedCircle,
    update: (peer: ConnectPeerState) => ConnectPeerState,
  ) => {
    const peers = Array.map(source.connectPeer.connection?.peers ?? [], update);
    const own = Array.findFirst(peers, (peer) => peer.id === source.connectPeer.id);

    return {
      ...source,
      connectPeer: { ...Option.getOrElse(own, () => source.connectPeer), connection: { peers } },
    };
  };

  const pausedCircle = mapPeers(STORY_SLACK_CIRCLE, (peer) =>
    peer.kind === "slack" ? { ...peer, status: "paused" } : peer,
  );
  const revokedCircle = mapPeers(STORY_DISCONNECTED_CIRCLE, (peer) =>
    peer.id === STORY_DISCONNECTED_CIRCLE.connectPeer.id
      ? { ...peer, status: "revoked", statusReason: null }
      : peer,
  );
  const discordPausedCircle = mapPeers(STORY_DISCORD_CIRCLE, (peer) =>
    peer.kind === "discord" ? { ...peer, status: "paused", statusReason: "guild_removed" } : peer,
  );
  const discordLapsedCircle = mapPeers(STORY_DISCORD_CIRCLE, (peer) =>
    peer.kind === "discord"
      ? { ...peer, status: "paused", statusReason: "host_subscription_lapsed" }
      : { ...peer, status: "paused", statusReason: "subscription_lapsed" },
  );
  const discordRevokedCircle = mapPeers(STORY_DISCORD_CIRCLE, (peer) =>
    peer.kind === "discord" ? { ...peer, status: "revoked", statusReason: "guild_removed" } : peer,
  );
  const discordLongNamesCircle = {
    ...mapPeers(STORY_DISCORD_CIRCLE, (peer) =>
      peer.kind === "discord"
        ? { ...peer, displayName: "Hooli Developer Relations, Community and Partnerships Server" }
        : peer,
    ),
    name: "Hooli community partner integrations and launch coordination",
  };
  const longNamesCircle = {
    ...mapPeers(STORY_SLACK_CIRCLE, (peer) =>
      peer.kind === "slack"
        ? { ...peer, displayName: "Rocicorp Engineering and Partnerships" }
        : peer,
    ),
    name: "Vendor: Rocicorp launch coordination and weekly syncs",
  };

  const circle = $derived.by(() => {
    if (variant === "discord") return STORY_DISCORD_CIRCLE;
    if (variant === "discord-paused") return discordPausedCircle;
    if (variant === "discord-lapsed") return discordLapsedCircle;
    if (variant === "discord-revoked") return discordRevokedCircle;
    if (variant === "discord-long-names") return discordLongNamesCircle;
    if (variant === "reintersect") return STORY_REINTERSECT_CIRCLE;
    if (variant === "paused") return pausedCircle;
    if (variant === "disconnected") return STORY_DISCONNECTED_CIRCLE;
    if (variant === "host-gone") return STORY_HOST_GONE_CIRCLE;
    if (variant === "revoked") return revokedCircle;
    if (variant === "long-names") return longNamesCircle;

    return STORY_SLACK_CIRCLE;
  });
  const connectionSettled = $derived(variant !== "loading" && variant !== "error");

  const connectionView = () => {
    if (variant === "loading") return { current: undefined, details: UNKNOWN };
    if (variant === "error") return { current: undefined, details: ERRORED };
    if (variant === "not-connected" || variant === "plain") {
      return { current: undefined, details: COMPLETE };
    }

    return { current: circle.connectPeer, details: COMPLETE };
  };

  setIsPhoneContext();
  setStoryZero((queryName) =>
    queryName === "connect.forCircle"
      ? connectionView()
      : { current: undefined, details: COMPLETE },
  );

  const circleConnection = useCircleConnection(() => circle.id);
  const connection = $derived(circleConnection.identity);
  const counterpart = $derived(connection?.counterpart);

  let guideTop = $state<number>();

  const measureTitleCentre: Attachment<HTMLElement> = (row) => {
    const title = row.querySelector("h1");
    if (!title) return;

    const observer = new ResizeObserver(() => {
      const fontSize = Number.parseFloat(getComputedStyle(title).fontSize);
      const rowTop = row.getBoundingClientRect().top;
      const { top, height } = title.getBoundingClientRect();

      guideTop = top - rowTop + height / 2 + fontSize * X_HEIGHT_CENTRE_EM;
    });
    observer.observe(row);

    return () => observer.disconnect();
  };
</script>

<main class="flex min-h-48 flex-col gap-4 bg-background px-4 py-6 text-foreground sm:px-6">
  {#if counterpart && connection?.readOnly}
    <ConnectedReadOnlyBanner
      workspace={counterpart.displayName}
      since={connection.readOnlySince}
      ownPeerId={connection.ownPeerId}
      peers={connection.peers}
    />
  {/if}
  <div
    class="relative flex min-h-11 items-start justify-between gap-3 sm:min-h-8 sm:gap-8"
    {@attach guide && measureTitleCentre}
  >
    {#if guide && guideTop !== undefined}
      <span
        class="pointer-events-none absolute inset-x-0 h-px bg-rose-500/70"
        style:top="{guideTop}px"
        aria-hidden="true"
      ></span>
    {/if}
    <div
      class="flex min-w-0 flex-1 items-center gap-x-3 gap-y-1 pl-2 sm:min-h-8 sm:flex-wrap sm:pl-3"
    >
      <CircleHeaderIdentity
        slug={circle.slug}
        emoji="🤝"
        name={circle.name}
        external={variant !== "plain"}
        {connection}
        {connectionSettled}
        {canManage}
        sectionLabel={section ? m.circles_apps_label() : null}
        {compactConnection}
        class="min-w-0 flex-1 sm:order-1 sm:flex-initial"
      />
      {#if description}
        <span
          class="order-2 hidden text-[13px] leading-[1.6] text-border sm:inline"
          aria-hidden="true"
        >
          |
        </span>
        <p
          class="order-3 hidden min-w-0 max-w-[520px] flex-1 truncate text-[13px] leading-[1.6] text-muted-foreground sm:block"
        >
          {description}
        </p>
      {/if}
    </div>
    <div
      class="flex shrink-0 -translate-y-2 items-center gap-1 pr-2 text-muted-foreground sm:translate-y-0 sm:pr-3"
      aria-hidden="true"
    >
      <span class="inline-flex size-11 items-center justify-center sm:size-8">
        <Bell class="size-[15px]" />
      </span>
      <span class="inline-flex size-11 items-center justify-center sm:size-8">
        <Ellipsis class="size-4" />
      </span>
    </div>
  </div>
  {#if description}
    <p class="pl-2 text-[13px] leading-[1.6] text-muted-foreground sm:hidden">{description}</p>
  {/if}
</main>
