<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { HTMLAttributes } from "svelte/elements";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import ConnectPeerLogo from "@reintersect/connect-svelte/components/ConnectPeerLogo";
  import {
    connectIdentity,
    type OwnConnectPeer,
  } from "@reintersect/connect-svelte/connectIdentity";
  import { m } from "@reintersect/copy/messages";
  import { CONNECT_ENDED_PEER_STATUSES, circlePath } from "@reintersect/effect/schema";
  import { DropdownContextMenu, IsPhone, Sidebar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Array } from "effect";
  import { useIntersectionObserver } from "runed";
  import { page } from "$app/state";
  import CircleListMarks from "$lib/components/connect/CircleListMarks.svelte";
  import ConnectDialog from "$lib/components/connect/ConnectDialog.svelte";
  import { circleConnectionMark } from "$lib/components/connect/circleConnectionMark";
  import { useConnectRequest } from "$lib/components/connect/connectRequest.svelte";
  import CircleActions from "$lib/components/teams/CircleActions.svelte";
  import LeaveCircleDialog from "$lib/components/teams/LeaveCircleDialog.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import {
    useCircleAmbientActivity,
    useCircleNotificationMute,
    useCircleReadState,
  } from "$lib/hooks";
  import CirclePrefetches from "$lib/prefetches/CirclePrefetches.svelte";
  import { useCircleEntryPrefetch } from "$lib/prefetches/useCircleEntryPrefetch.svelte";
  import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { testIdProps } from "$lib/utils";

  type SidebarMembership = NonNullable<QueryResultType<typeof queries.circles.myCircles>>[number];
  type SidebarCircle = NonNullable<SidebarMembership["team"]>;

  interface Props extends HTMLAttributes<HTMLLIElement> {
    connectPeer?: OwnConnectPeer;
    isOwner: boolean;
    lastSeenActivityId: string | null;
    notificationCount: number;
    notificationMode: SidebarMembership["notificationMode"];
    notificationsMutedAt: number | null;
    notificationsMutedUntil: number | null;
    team: SidebarCircle;
  }

  const {
    connectPeer,
    isOwner,
    lastSeenActivityId,
    notificationCount,
    notificationMode,
    notificationsMutedAt,
    notificationsMutedUntil,
    team,
    ...rest
  }: Props = $props();

  const circleSlug = $derived(team.slug);
  const teamId = $derived(team.id);
  const href = $derived(circlePath({ teamSlug: circleSlug }));
  const isActive = $derived(page.url.pathname === href || page.url.pathname.startsWith(`${href}/`));

  const peerQuery = useZeroQuery(() =>
    team.external && connectPeer === undefined
      ? queries.connect.forCircle({ teamId: team.id })
      : undefined,
  );
  const ownPeer = $derived(connectPeer ?? peerQuery.current);
  const connection = $derived(ownPeer ? connectIdentity(ownPeer) : undefined);
  const counterpart = $derived(connection?.counterpart);
  const detached = $derived.by(() => {
    const own = peerQuery.current;
    if (counterpart) return undefined;
    if (own === undefined) return peerQuery.notFound ? "not_connected" : undefined;

    const ended =
      Array.contains(CONNECT_ENDED_PEER_STATUSES, own.status) ||
      Array.some(
        own.connection?.peers ?? [],
        ({ role, joinedAt }) => role === "peer" && joinedAt !== null,
      );

    return ended ? "ended" : "not_connected";
  });
  const connectionMark = $derived(circleConnectionMark({ connection, detached }));

  // const isHomeActive = $derived(page.url.pathname === `/circles/${slug}`);
  // const isCollapsibleOpen = $derived(!!slug && page.url.pathname.startsWith(`/circles/${slug}`));

  let leaveDialogOpen = $state(false);
  const connectRequest = useConnectRequest();
  const sidebar = Sidebar.useSidebar();
  const phone = new IsPhone();
  const circleMute = useCircleNotificationMute(() => ({
    member: { notificationsMutedAt, notificationsMutedUntil },
    teamSlug: team.slug,
  }));
  const ambientActivity = useCircleAmbientActivity(() => ({ lastSeenActivityId, team }));
  const circleRead = useCircleReadState(() => ({
    isUnread: notificationCount > 0 || ambientActivity.isUnread,
    teamId: team.id,
  }));
  const isNotify = $derived(notificationCount > 0 && !circleMute.isMuted);
  const hasAmbientActivity = $derived(!circleMute.isMuted && ambientActivity.isUnread);

  const closeMobileSidebar = () => {
    if (sidebar.isMobile) sidebar.setOpenMobile(false);
  };

  const prefetchIntent = usePrefetchIntent();
  useCircleEntryPrefetch(() => ({
    ttl: INTENT_PREFETCH_TTL,
    target: prefetchIntent.active ? { circleSlug, teamId } : undefined,
  }));

  let row = $state<HTMLLIElement | null>(null);
  let visible = $state(false);
  const sidebarOpen = $derived(sidebar.isMobile ? sidebar.openMobile : sidebar.open);
  const activityPrefetch = $derived(sidebarOpen && visible && (isNotify || hasAmbientActivity));

  useIntersectionObserver(
    () => row,
    (entries) => {
      const entry = entries.at(-1);
      visible = Boolean(entry?.isIntersecting && entry.intersectionRatio > 0);
    },
    { threshold: 0.01 },
  );
</script>

<LeaveCircleDialog teamId={team.id} {isOwner} bind:open={leaveDialogOpen} />

{#if connectRequest.dialogProps}
  <ConnectDialog {...connectRequest.dialogProps} teamId={team.id} />
{/if}

{#if prefetchIntent.active || activityPrefetch}
  <CirclePrefetches slug={circleSlug} {teamId} />
{/if}

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <Sidebar.MenuItem
      {...rest}
      bind:ref={row}
      data-sidebar-activity={`circle:${teamId}`}
      data-sidebar-unread={isNotify}
      data-sidebar-ambient={hasAmbientActivity}
      {@attach prefetchIntent.attach}
    >
      <Sidebar.MenuButton
        class="group-hover/menu-item:bg-sidebar-accent group-hover/menu-item:text-sidebar-accent-foreground desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25"
        {isActive}
        {...testIdProps("circleButton")}
      >
        {#snippet child({ props })}
          <a {href} {...props} data-sveltekit-preload-code="viewport" onclick={closeMobileSidebar}>
            {#if counterpart}
              <ConnectPeerLogo
                id={counterpart.id}
                organizationId={counterpart.organizationId}
                name={counterpart.displayName}
                avatarUrl={counterpart.avatarUrl}
                class="size-4"
                fallbackClass="text-[7px]"
              />
              <span class="flex min-w-0 items-baseline gap-1.5">
                <span
                  class="min-w-0 truncate"
                  class:font-medium={isNotify}
                  class:text-muted-foreground={circleMute.isMuted}
                >
                  {counterpart.displayName}
                </span>
                {#if counterpart.displayName !== team.name}
                  <span class="min-w-0 shrink-[999] truncate text-xs text-muted-foreground">
                    {team.name}
                  </span>
                {/if}
              </span>
            {:else}
              <span class="flex size-4 shrink-0 items-center justify-center">{team.emoji}</span>
              <span
                class="min-w-0 truncate"
                class:font-medium={isNotify}
                class:text-muted-foreground={circleMute.isMuted}
              >
                {team.name}
              </span>
            {/if}
            <CircleListMarks visibility={team.visibility} connection={connectionMark} />
            {#if !isNotify && hasAmbientActivity}
              <span class="sr-only">{m.common_labels_new_activity()}</span>
            {/if}
          </a>
        {/snippet}
      </Sidebar.MenuButton>
      {#if isNotify}
        <Sidebar.MenuBadge class="transition-opacity group-hover/menu-item:lg:opacity-0">
          {notificationCount}
        </Sidebar.MenuBadge>
      {:else if hasAmbientActivity}
        <Sidebar.MenuBadge
          aria-hidden="true"
          class="transition-opacity group-hover/menu-item:lg:opacity-0"
        >
          <span class="size-2 rounded-full bg-brand-500"></span>
        </Sidebar.MenuBadge>
      {/if}
      <div>
        <DropdownContextMenu.Button>
          {#snippet child({ props: dropdownProps })}
            <Sidebar.MenuAction showOnHover {...dropdownProps}> <Ellipsis /> </Sidebar.MenuAction>
          {/snippet}
        </DropdownContextMenu.Button>
      </div>
    </Sidebar.MenuItem>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.circles_actions_label()}
    onCloseAutoFocus={(event) => { if (!phone.current) event.preventDefault(); }}
  >
    <CircleActions
      slug={team.slug}
      {circleMute}
      {circleRead}
      {notificationMode}
      onNavigate={closeMobileSidebar}
      onLeaveRequest={() => (leaveDialogOpen = true)}
      onConnectRequest={connectRequest.request}
    />
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
