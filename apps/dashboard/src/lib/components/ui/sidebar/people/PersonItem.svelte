<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { HTMLAttributes } from "svelte/elements";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { isViewerTimeZone, LocalTime } from "@reintersect/tiptap-svelte";
  import { DropdownContextMenu, IsPhone, Sidebar } from "@reintersect/ui";
  import { watch } from "runed";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import PersonMenuItems from "$lib/components/ui/sidebar/people/PersonMenuItems.svelte";
  import {
    type PersonConversation,
    useMemoryExtrasFeature,
    usePersonMuteState,
    usePersonReadState,
  } from "$lib/hooks";
  import PersonPrefetches from "$lib/prefetches/PersonPrefetches.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { useIsIdle } from "$lib/stores/idle.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props extends HTMLAttributes<HTMLLIElement> {
    id: string;
    user: NonNullable<QueryResultType<typeof queries.people.myPeople>[number]["user"]>;
    conversation: PersonConversation | undefined;
    timeZone: string | null | undefined;
  }

  const { id, user, conversation, timeZone, ...rest }: Props = $props();

  const sidebar = Sidebar.useSidebar();
  const phone = new IsPhone();
  const memoryExtras = useMemoryExtrasFeature();
  const readState = usePersonReadState(() => ({ personId: id, conversation }));
  const muteState = usePersonMuteState(() => ({ personId: id, conversation }));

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
      data-sidebar-activity={`person:${id}`}
      data-sidebar-unread={!muteState.isMuted && (displayedUnreadCount > 0 || readState.isMarkedUnread)}
      {@attach prefetchIntent.attach}
    >
      <Sidebar.MenuButton
        isActive={page.url.pathname === `/people/${id}`}
        {...testIdProps("personButton")}
        class="group-has-[[data-local-time]]/menu-item:md:pr-24 desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25"
      >
        {#snippet child({ props })}
          <a
            href={resolve(`/people/${id}`)}
            {...props}
            data-sveltekit-preload-code="viewport"
            onclick={closeMobileSidebar}
          >
            <AvatarWrapper sizes="16px" memberId={id} {user} class="size-4" />
            <p class:text-muted-foreground={muteState.isMuted}>{userDisplayName(user)}</p>
          </a>
        {/snippet}
      </Sidebar.MenuButton>
      {#if showLocalTime}
        <Sidebar.MenuBadge
          data-local-time=""
          class="text-[11px] text-muted-foreground/60 transition-opacity max-md:hidden group-hover/menu-item:lg:opacity-0"
        >
          <LocalTime {timeZone} />
        </Sidebar.MenuBadge>
      {/if}
      {#if showBadge}
        <Sidebar.MenuBadge class="gap-1 transition-opacity group-hover/menu-item:lg:opacity-0">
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
    <PersonMenuItems personId={id} {readState} {muteState} />
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
