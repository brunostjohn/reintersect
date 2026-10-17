<script module lang="ts">
  const sidebarSettled = { current: false };
</script>

<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { HTMLAttributes } from "svelte/elements";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Pin from "@lucide/svelte/icons/pin";
  import ConnectPeerLogo from "@reintersect/connect-svelte/components/ConnectPeerLogo";
  import {
    connectIdentity,
    type OwnConnectPeer,
  } from "@reintersect/connect-svelte/connectIdentity";
  import { m } from "@reintersect/copy/messages";
  import { isChatCapableCircle } from "@reintersect/database/circleChat";
  import { CONNECT_ENDED_PEER_STATUSES, circlePath } from "@reintersect/effect/schema";
  import { cn, DropdownContextMenu, IsPhone, Sidebar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { teamHead } from "@reintersect/zero/helpers";
  import { Array } from "effect";
  import { useIntersectionObserver } from "runed";
  import { onMount, untrack } from "svelte";
  import { navigating, page } from "$app/state";
  import {
    activeCircleChatView,
    isCircleChatSurface,
  } from "$lib/components/circleChat/shell/circleViews";
  import CircleListMarks from "$lib/components/connect/CircleListMarks.svelte";
  import ConnectDialog from "$lib/components/connect/ConnectDialog.svelte";
  import { circleConnectionMark } from "$lib/components/connect/circleConnectionMark";
  import { useConnectRequest } from "$lib/components/connect/connectRequest.svelte";
  import CircleActions from "$lib/components/teams/CircleActions.svelte";
  import LeaveCircleDialog from "$lib/components/teams/LeaveCircleDialog.svelte";
  import { useSidebarSwap } from "$lib/components/ui/sidebar/sidebarSwapContext.svelte";
  import { afterNextPaint } from "$lib/components/ui/sidebar/sidebarSwapNavigation";
  import { useZeroQuery } from "$lib/components/zero";
  import {
    useCircleAmbientActivity,
    useCircleNotificationMute,
    useCircleReadState,
  } from "$lib/hooks";
  import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
  import { useCircleNavExpansion } from "$lib/preferences/circleNavExpansion.svelte";
  import CirclePrefetches from "$lib/prefetches/CirclePrefetches.svelte";
  import { useCircleEntryPrefetch } from "$lib/prefetches/useCircleEntryPrefetch.svelte";
  import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { testIdProps } from "$lib/utils";
  import CircleSubNav from "./CircleSubNav.svelte";
  import { useSubNavMotion } from "./subNavMotion.svelte";

  type SidebarMembership = NonNullable<QueryResultType<typeof queries.circles.myCircles>>[number];
  type SidebarCircle = NonNullable<SidebarMembership["team"]>;

  interface Props extends HTMLAttributes<HTMLLIElement> {
    connectPeer?: OwnConnectPeer;
    isOwner: boolean;
    lastSeenActivityId: string | null;
    chatReadEntryId: string | null;
    notificationCount: number;
    notificationMode: SidebarMembership["notificationMode"];
    notificationsMutedAt: number | null;
    notificationsMutedUntil: number | null;
    team: SidebarCircle;
    pinned?: boolean;
    onJoin?: () => void;
    joinPending?: boolean;
  }

  const {
    connectPeer,
    isOwner,
    lastSeenActivityId,
    chatReadEntryId,
    notificationCount,
    notificationMode,
    notificationsMutedAt,
    notificationsMutedUntil,
    team,
    pinned = false,
    onJoin,
    joinPending = false,
    class: className,
    ...rest
  }: Props = $props();

  const ROW_BUTTON_CLASS =
    "group-hover/menu-item:bg-sidebar-accent group-hover/menu-item:text-sidebar-accent-foreground desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25";
  const SUB_NAV_BUTTON_CLASS =
    "group-has-[[data-sidebar=menu-action]]/menu-item:pr-14 group-has-[[data-sidebar=menu-action]]/menu-item:group-has-[[data-sidebar=menu-badge]]/menu-item:max-md:pr-20";
  const SUB_NAV_BADGE_CLASS = "group-has-[[data-sidebar=menu-action]]/menu-item:max-md:right-14";
  const SUB_NAV_TOGGLE_CLASS = "group/circle-nav-toggle right-8 after:-inset-x-1 [&>svg]:size-3.5";
  const PEEK_BUTTON_CLASS = "pr-12";
  const GLYPH_CLASS = "size-3 shrink-0 text-muted-foreground";

  const circleSlug = $derived(team.slug);
  const teamId = $derived(team.id);
  const href = $derived(circlePath({ teamSlug: circleSlug }));
  const inCircle = (pathname: string) => pathname === href || pathname.startsWith(`${href}/`);
  const sidebarSwap = useSidebarSwap();
  const shownUrl = $derived(sidebarSwap?.appDeparture ?? page.url);
  const isActive = $derived(inCircle(shownUrl.pathname));
  const isHeadedTo = $derived(
    inCircle(
      sidebarSwap?.appDeparture?.pathname ?? navigating.to?.url.pathname ?? page.url.pathname,
    ),
  );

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

  let leaveDialogOpen = $state(false);
  const connectRequest = useConnectRequest();
  const sidebar = Sidebar.useSidebar();
  const phone = new IsPhone();
  const circleMute = useCircleNotificationMute(() => ({
    member: { notificationsMutedAt, notificationsMutedUntil },
    teamSlug: team.slug,
  }));
  const chatFlag = useCircleChatFlag();
  const navExpansion = useCircleNavExpansion();
  const chatCapable = $derived(
    ownPeer === undefined
      ? !team.external || peerQuery.notFound
      : isChatCapableCircle({ connectPeer: ownPeer }),
  );
  const chatSurface = $derived(
    isCircleChatSurface({ flag: chatFlag.flagValue, kind: team.kind, chatCapable }),
  );
  const latestStreamEntryId = $derived(teamHead(team).latestStreamEntryId);
  const ambientActivity = useCircleAmbientActivity(() => ({
    lastSeenActivityId,
    team,
    chat: chatSurface ? { latestStreamEntryId, chatReadEntryId } : null,
  }));
  const circleRead = useCircleReadState(() => ({
    isUnread: notificationCount > 0 || ambientActivity.isUnread,
    teamId: team.id,
    chatEntryId: chatSurface ? latestStreamEntryId : null,
  }));
  const isNotify = $derived(notificationCount > 0 && !circleMute.isMuted);
  const peeking = $derived(onJoin !== undefined);
  const hasSubNav = $derived(!peeking && chatSurface);
  const subNavOpen = $derived(hasSubNav && navExpansion.isExpanded(teamId, isHeadedTo));
  const activeView = $derived(
    isActive
      ? activeCircleChatView({ pathname: shownUrl.pathname, teamSlug: circleSlug })
      : undefined,
  );
  const readingChat = $derived(chatSurface && activeView === "chat");
  const hasAmbientActivity = $derived(
    !(circleMute.isMuted || readingChat) && ambientActivity.isUnread,
  );
  const rowActive = $derived(isActive && !(subNavOpen && activeView !== undefined));
  const uid = $props.id();
  const subNavId = `${uid}-sub-nav`;

  $effect(() => navExpansion.follow(teamId, isHeadedTo));

  onMount(() => {
    if (!sidebarSettled.current) void afterNextPaint().then(() => (sidebarSettled.current = true));
  });

  const closeMobileSidebar = () => {
    if (sidebar.isMobile) sidebar.setOpenMobile(false);
  };

  const prefetchIntent = usePrefetchIntent();
  useCircleEntryPrefetch(() => ({
    ttl: INTENT_PREFETCH_TTL,
    target: prefetchIntent.active ? { circleSlug, teamId } : undefined,
    chat: chatSurface,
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

  const subNav = useSubNavMotion({
    open: () => subNavOpen,
    shownAtMount: untrack(() => subNavOpen) && !sidebarSettled.current,
    animate: () => visible && sidebarOpen && sidebarSettled.current && !sidebarSwap?.appStill,
    row: () => row,
  });

  const toggleSubNav = () => navExpansion.setExpanded(teamId, !subNavOpen);
</script>

<LeaveCircleDialog teamId={team.id} {isOwner} bind:open={leaveDialogOpen} />

{#if connectRequest.dialogProps}
  <ConnectDialog {...connectRequest.dialogProps} teamId={team.id} />
{/if}

{#if prefetchIntent.active || activityPrefetch}
  <CirclePrefetches slug={circleSlug} {teamId} chat={chatSurface} entry={prefetchIntent.active} />
{/if}

{#snippet rowBody()}
  <div data-sidebar="menu-item" class="group/menu-item relative" {@attach prefetchIntent.attach}>
    <Sidebar.MenuButton
      class={cn(
        ROW_BUTTON_CLASS,
        hasSubNav && SUB_NAV_BUTTON_CLASS,
        peeking && PEEK_BUTTON_CLASS,
      )}
      isActive={rowActive}
      {...testIdProps("circleButton")}
    >
      {#snippet child({ props })}
        <a {href} {...props} onclick={closeMobileSidebar}>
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
          <span class="flex shrink-0 items-center gap-1.5">
            <CircleListMarks visibility={team.visibility} connection={connectionMark} />
            {#if pinned}
              <span class="flex shrink-0" title={m.circles_all_pinned()}>
                <Pin class={GLYPH_CLASS} aria-label={m.circles_all_pinned()} />
              </span>
            {/if}
          </span>
          {#if !isNotify && hasAmbientActivity}
            <span class="sr-only">{m.common_labels_new_activity()}</span>
          {/if}
        </a>
      {/snippet}
    </Sidebar.MenuButton>
    {#if onJoin}
      <button
        type="button"
        class="absolute top-1.5 right-1 flex h-5 items-center rounded-md px-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
        disabled={joinPending}
        aria-label={m.circles_sidebar_join_circle({ name: team.name })}
        onclick={onJoin}
        {...testIdProps("circleJoinButton")}
      >
        {m.circles_sidebar_join()}
      </button>
    {:else if circleMute.isMuted}
      <Sidebar.MenuBadge class={hasSubNav ? SUB_NAV_BADGE_CLASS : undefined}>
        <BellOff
          class="size-3.5 text-muted-foreground"
          aria-label={m.common_status_notifications_muted()}
        />
      </Sidebar.MenuBadge>
    {:else if !subNavOpen && isNotify}
      <Sidebar.MenuBadge class={hasSubNav ? SUB_NAV_BADGE_CLASS : undefined}>
        {notificationCount}
      </Sidebar.MenuBadge>
    {:else if !subNavOpen && hasAmbientActivity}
      <Sidebar.MenuBadge aria-hidden="true" class={hasSubNav ? SUB_NAV_BADGE_CLASS : undefined}>
        <span class="size-2 rounded-full bg-brand-500"></span>
      </Sidebar.MenuBadge>
    {/if}
    {#if hasSubNav}
      <Sidebar.MenuAction
        showOnHover
        class={SUB_NAV_TOGGLE_CLASS}
        aria-label={m.circle_chat_shell_nav_toggle({ name: team.name })}
        aria-expanded={subNavOpen ? "true" : "false"}
        aria-controls={subNav.mounted ? subNavId : undefined}
        data-state={subNavOpen ? "open" : "closed"}
        onmousedown={(event) => event.preventDefault()}
        onclick={toggleSubNav}
        {...testIdProps("circleSubNavToggle")}
      >
        <ChevronRight
          class="transition-transform duration-200 group-data-[state=open]/circle-nav-toggle:rotate-90 motion-reduce:transition-none"
        />
      </Sidebar.MenuAction>
    {/if}
    {#if !peeking}
      <div>
        <DropdownContextMenu.Button>
          {#snippet child({ props: dropdownProps })}
            <Sidebar.MenuAction
              showOnHover
              {...dropdownProps}
              aria-label={m.circles_all_row_options({ name: team.name })}
            >
              <Ellipsis />
            </Sidebar.MenuAction>
          {/snippet}
        </DropdownContextMenu.Button>
      </div>
    {/if}
  </div>
{/snippet}

<li
  {...rest}
  bind:this={row}
  class={cn("relative", className)}
  data-sidebar-activity={`circle:${teamId}`}
  data-sidebar-unread={isNotify}
  data-sidebar-ambient={hasAmbientActivity}
>
  {#if peeking}
    {@render rowBody()}
  {:else}
    <DropdownContextMenu.Root>
      <DropdownContextMenu.Area>{@render rowBody()}</DropdownContextMenu.Area>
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
  {/if}
  {#if hasSubNav && subNav.mounted}
    <div
      id={subNavId}
      class="overflow-hidden"
      hidden={!subNav.shown}
      data-circle-sub-nav-content=""
      {@attach subNav.outer}
    >
      <div {@attach subNav.inner}>
        <CircleSubNav
          slug={circleSlug}
          {teamId}
          {activeView}
          unreadCount={isNotify ? notificationCount : 0}
          ambient={!isNotify && hasAmbientActivity}
          onNavigate={closeMobileSidebar}
        />
      </div>
    </div>
  {/if}
</li>
