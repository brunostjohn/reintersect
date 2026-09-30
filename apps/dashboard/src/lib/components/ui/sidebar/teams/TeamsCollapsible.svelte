<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { HTMLAttributes } from "svelte/elements";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import { circlePath } from "@reintersect/effect/schema";
  import { DropdownContextMenu, Sidebar } from "@reintersect/ui";
  import { useIntersectionObserver } from "runed";
  import { page } from "$app/state";
  import CircleActions from "$lib/components/teams/CircleActions.svelte";
  import LeaveCircleDialog from "$lib/components/teams/LeaveCircleDialog.svelte";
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
    isOwner: boolean;
    lastSeenActivityId: string | null;
    notificationCount: number;
    notificationMode: SidebarMembership["notificationMode"];
    notificationsMutedAt: number | null;
    notificationsMutedUntil: number | null;
    team: SidebarCircle;
  }

  const {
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

  // const isHomeActive = $derived(page.url.pathname === `/circles/${slug}`);
  // const isCollapsibleOpen = $derived(!!slug && page.url.pathname.startsWith(`/circles/${slug}`));

  let leaveDialogOpen = $state(false);
  const sidebar = Sidebar.useSidebar();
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
            <span class="flex size-4 shrink-0 items-center justify-center">{team.emoji}</span>
            <span class:font-medium={isNotify} class:text-muted-foreground={circleMute.isMuted}>
              {team.name}
            </span>
            {#if !isNotify && hasAmbientActivity}
              <span class="sr-only">{m.common_labels_new_activity()}</span>
            {/if}
            {#if team.visibility === "private"}
              <Lock class="!size-3 text-muted-foreground" />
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
  <DropdownContextMenu.Content onCloseAutoFocus={(e) => e.preventDefault()}>
    <CircleActions
      slug={team.slug}
      {circleMute}
      {circleRead}
      {notificationMode}
      onLeaveRequest={() => (leaveDialogOpen = true)}
    />
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
