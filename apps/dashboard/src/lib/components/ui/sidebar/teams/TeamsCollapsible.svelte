<script lang="ts">
  import type { TeamVisibility } from "@reintersect/database/zero";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Lock from "@lucide/svelte/icons/lock";
  import { DropdownContextMenu, Sidebar } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import CircleActions from "$lib/components/teams/CircleActions.svelte";
  import LeaveCircleDialog from "$lib/components/teams/LeaveCircleDialog.svelte";
  import CirclePrefetches from "$lib/prefetches/CirclePrefetches.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    name: string;
    emoji: string;
    slug: string;
    teamId: string;
    visibility: TeamVisibility;
    notificationCount: number;
  }

  const { name, emoji, slug, teamId, notificationCount, visibility }: Props = $props();

  const isNotify = $derived(notificationCount > 0);

  // const isHomeActive = $derived(page.url.pathname === `/circles/${slug}`);
  // const isCollapsibleOpen = $derived(!!slug && page.url.pathname.startsWith(`/circles/${slug}`));

  let leaveDialogOpen = $state(false);
  const sidebar = Sidebar.useSidebar();

  const closeMobileSidebar = () => {
    if (sidebar.isMobile) sidebar.setOpenMobile(false);
  };

  let prefetchIntent = $state(false);
  const latchPrefetch = () => {
    prefetchIntent = true;
  };
</script>

<LeaveCircleDialog {slug} bind:open={leaveDialogOpen} />

{#if prefetchIntent}
  <CirclePrefetches {slug} {teamId} />
{/if}

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <Sidebar.MenuItem onpointerenter={latchPrefetch} onfocusin={latchPrefetch}>
      <Sidebar.MenuButton
        class="group-hover/menu-item:bg-sidebar-accent group-hover/menu-item:text-sidebar-accent-foreground desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25"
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
