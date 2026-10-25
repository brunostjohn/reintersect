<script lang="ts">
  import "$lib/components/ui/sidebar/sidebarNames.css";
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { HTMLAttributes } from "svelte/elements";
  import type { MemberStatusSource } from "$lib/presence/types";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Pin from "@lucide/svelte/icons/pin";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { isViewerTimeZone, LocalTime } from "@reintersect/tiptap-svelte";
  import { cn, DropdownContextMenu, IsPhone, Sidebar } from "@reintersect/ui";
  import { watch } from "runed";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import CustomStatus from "$lib/components/memberStatus/CustomStatus.svelte";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import PersonMenuItems from "$lib/components/ui/sidebar/people/PersonMenuItems.svelte";
  import SidebarOpenInNewTabItem from "$lib/components/ui/sidebar/SidebarOpenInNewTabItem.svelte";
  import {
    type PersonConversation,
    useMemoryExtrasFeature,
    usePersonMuteState,
    usePersonReadState,
  } from "$lib/hooks";
  import PersonPrefetches from "$lib/prefetches/PersonPrefetches.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { useMemberStatus } from "$lib/presence/customStatus.svelte";
  import { useIsIdle } from "$lib/stores/idle.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props extends HTMLAttributes<HTMLLIElement> {
    id: string;
    user: NonNullable<QueryResultType<typeof queries.people.myPeople>[number]["user"]>;
    conversation: PersonConversation | undefined;
    timeZone: string | null | undefined;
    status?: MemberStatusSource;
    pinned?: boolean;
  }

  const { id, user, conversation, timeZone, status, pinned = false, ...rest }: Props = $props();

  const sidebar = Sidebar.useSidebar();
  const phone = new IsPhone();
  const href = $derived(resolve(`/people/${id}`));
  const memoryExtras = useMemoryExtrasFeature();
  const readState = usePersonReadState(() => ({ personId: id, conversation }));
  const muteState = usePersonMuteState(() => ({ personId: id, conversation }));
  const memberStatus = useMemberStatus(() => status);

  const unreadCount = $derived(readState.unreadCount);
  // svelte-ignore state_referenced_locally
  let displayedUnreadCount = $state(unreadCount);
  const isIdle = useIsIdle(1000);
  const isViewingConversation = $derived(
    page.url.pathname.startsWith(`/people/${id}`) && !isIdle.current,
  );

  watch(
    () => [unreadCount, isIdle.current],
    () => {
      if (unreadCount < displayedUnreadCount || !isViewingConversation) {
        displayedUnreadCount = unreadCount;
      }
    },
  );

  const showBadge = $derived(
    displayedUnreadCount > 0 || readState.isMarkedUnread || muteState.isMuted,
  );
  const showLocalTime = $derived(
    memoryExtras.current && !showBadge && timeZone != null && !isViewerTimeZone(timeZone),
  );

  const closeMobileSidebar = () => {
    if (sidebar.isMobile) sidebar.setOpenMobile(false);
  };

  const prefetchIntent = usePrefetchIntent();
</script>

{#if prefetchIntent.active}
  <PersonPrefetches {id} />
{/if}

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <Sidebar.MenuItem
      {...rest}
      data-sidebar-name-row
      data-sidebar-activity={`person:${id}`}
      data-sidebar-unread={!muteState.isMuted && (displayedUnreadCount > 0 || readState.isMarkedUnread)}
      {@attach prefetchIntent.attach}
    >
      <Sidebar.MenuButton
        isActive={page.url.pathname === `/people/${id}`}
        {...testIdProps("personButton")}
        class="group-hover/menu-item:bg-sidebar-accent group-hover/menu-item:text-sidebar-accent-foreground desktop:data-[active=true]:bg-muted-foreground/25"
      >
        {#snippet child({ props })}
          <a
            {href}
            {...props}
            class={cn(props.class as string | undefined, "sidebar-name-link")}
            onclick={closeMobileSidebar}
          >
            <AvatarWrapper sizes="16px" memberId={id} {user} class="size-4" presence />
            <p
              class="sidebar-name-title min-w-0 flex-1 overflow-hidden whitespace-nowrap"
              class:text-muted-foreground={muteState.isMuted}
            >
              {userDisplayName(user)}
            </p>
            {#if memberStatus.displayed}
              <CustomStatus
                status={memberStatus.displayed}
                class="-ml-1 shrink-0 !overflow-visible"
              />
            {/if}
            {#if pinned}
              <span class="flex shrink-0" title={m.people_pinned()}>
                <Pin class="size-3 shrink-0 text-muted-foreground" aria-label={m.people_pinned()} />
              </span>
            {/if}
          </a>
        {/snippet}
      </Sidebar.MenuButton>
      {#if showLocalTime}
        <Sidebar.MenuBadge
          data-local-time=""
          class="text-[11px] text-muted-foreground/60 max-md:hidden"
        >
          <LocalTime {timeZone} />
        </Sidebar.MenuBadge>
      {/if}
      {#if showBadge}
        <Sidebar.MenuBadge class="gap-1">
          {#if muteState.isMuted}
            <BellOff
              class="size-3.5 text-muted-foreground"
              aria-label={m.common_status_notifications_muted()}
            />
          {/if}
          {#if displayedUnreadCount > 0}
            {displayedUnreadCount}
          {:else if readState.isMarkedUnread}
            <span class="size-2 rounded-full bg-brand-500">
              <span class="sr-only">{m.sidebar_people_marked_unread()}</span>
            </span>
          {/if}
        </Sidebar.MenuBadge>
      {/if}
      <div>
        <DropdownContextMenu.Button>
          {#snippet child({ props: dropdownProps })}
            <Sidebar.MenuAction
              class="rounded-md text-muted-foreground transition-colors hover:bg-sidebar-foreground/15 hover:text-sidebar-foreground focus-visible:bg-sidebar-foreground/15 focus-visible:text-sidebar-foreground"
              showOnHover
              aria-label={m.common_a11y_actions_for({ name: userDisplayName(user) })}
              {...dropdownProps}
            >
              <Ellipsis />
            </Sidebar.MenuAction>
          {/snippet}
        </DropdownContextMenu.Button>
      </div>
    </Sidebar.MenuItem>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.common_a11y_actions_for({ name: userDisplayName(user) })}
    onCloseAutoFocus={(event) => { if (!phone.current) event.preventDefault(); }}
  >
    <SidebarOpenInNewTabItem {href} />
    <PersonMenuItems personId={id} {readState} {muteState} movablePin={pinned} />
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
