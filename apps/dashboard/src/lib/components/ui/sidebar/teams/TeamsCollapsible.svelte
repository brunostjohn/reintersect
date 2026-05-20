<script lang="ts">
  import type { TeamVisibility } from "@reintersect/database/zero";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Lock from "@lucide/svelte/icons/lock";
  import { queries } from "@reintersect/backend/zero";
  import { Dropdown, DropdownContextMenu, Sidebar } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import CircleActions from "$lib/components/teams/CircleActions.svelte";
  import LeaveCircleDialog from "$lib/components/teams/LeaveCircleDialog.svelte";
  import { usePrefetch } from "$lib/hooks";
  import { testIdProps } from "$lib/utils";

  interface Props {
    name: string;
    emoji: string;
    slug: string;
    visibility: TeamVisibility;
    notificationCount: number;
  }

  const { name, emoji, slug, notificationCount, visibility }: Props = $props();

  const isNotify = $derived(notificationCount > 0);

  const _thisCirclePrefetch = usePrefetch(() => ({
    queries: queries.circles.thisCircle({ circleSlug: slug }),
    ttl: "10m",
  }));

  const _meMemberPrefetch = usePrefetch(() => ({
    queries: queries.circles.meMember({ teamSlug: slug }),
    ttl: "10m",
  }));

  const _postsInCirclePrefetch = usePrefetch(() => ({
    queries: queries.circles.postsInCircle({
      circleSlug: slug,
      limit: 20,
      dir: "backward",
    }),
    ttl: "10m",
  }));

  // const isHomeActive = $derived(page.url.pathname === `/circles/${slug}`);
  // const isCollapsibleOpen = $derived(!!slug && page.url.pathname.startsWith(`/circles/${slug}`));

  let leaveDialogOpen = $state(false);
  const sidebar = Sidebar.useSidebar();

  const closeMobileSidebar = () => {
    if (sidebar.isMobile) sidebar.setOpenMobile(false);
  };
</script>

<LeaveCircleDialog {slug} bind:open={leaveDialogOpen} />

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <Sidebar.MenuItem>
      <Sidebar.MenuButton
        class="group-hover/menu-item:bg-sidebar-accent group-hover/menu-item:text-sidebar-accent-foreground"
        isActive={page.url.pathname.startsWith(`/circles/${slug}`)}
        {...testIdProps("circleButton")}
      >
        {#snippet child({ props })}
          <a
            href={resolve(`/circles/${slug}`)}
            {...props}
            data-sveltekit-preload-code="viewport"
            onclick={closeMobileSidebar}
          >
            <p>{emoji}</p>
            <span class:font-medium={isNotify}>{name}</span>
            {#if visibility === "private"}
              <Lock class="!size-3 text-muted-foreground" />
            {/if}
          </a>
        {/snippet}
      </Sidebar.MenuButton>
      {#if isNotify}
        <Sidebar.MenuBadge class="transition-opacity group-hover/menu-item:md:opacity-0">
          {notificationCount}
        </Sidebar.MenuBadge>
      {/if}
      <div class="max-lg:hidden">
        <DropdownContextMenu.Button>
          {#snippet child({ props: dropdownProps })}
            <Sidebar.MenuAction showOnHover {...dropdownProps}> <Ellipsis /> </Sidebar.MenuAction>
          {/snippet}
        </DropdownContextMenu.Button>
      </div>
    </Sidebar.MenuItem>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content onCloseAutoFocus={(e) => e.preventDefault()}>
    <CircleActions {slug} onLeaveRequest={() => (leaveDialogOpen = true)} />
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
