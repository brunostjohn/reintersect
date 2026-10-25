<script lang="ts">
  import type { Snippet } from "svelte";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { DropdownContextMenu, IsPhone, Sidebar } from "@reintersect/ui";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { testIdProps } from "$lib/utils";
  import SidebarOpenInNewTabItem from "./SidebarOpenInNewTabItem.svelte";

  interface Props {
    href: string;
    label: string;
    active: boolean;
    testId: string;
    newsLabel?: string;
    menuLabel?: string;
    menu?: Snippet;
    prefetch?: Snippet;
  }

  const { href, label, active, testId, newsLabel, menuLabel, menu, prefetch }: Props = $props();

  const BUTTON_CLASS =
    "text-muted-foreground hover:text-primary group-has-[[data-sidebar=menu-badge]]/menu-item:pr-8 desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25";

  const sidebar = Sidebar.useSidebar();
  const phone = new IsPhone();
  const intent = usePrefetchIntent();

  const closeMobileSidebar = () => {
    if (sidebar.isMobile) sidebar.setOpenMobile(false);
  };
</script>

{#snippet row()}
  <Sidebar.MenuButton class={BUTTON_CLASS} isActive={active} {...testIdProps(testId)}>
    {#snippet child({ props })}
      <a
        {href}
        {...props}
        onclick={closeMobileSidebar}
        {@attach prefetch ? intent.attach : undefined}
      >
        <Ellipsis />
        <span>{label}</span>
        {#if newsLabel}
          <span class="sr-only">{newsLabel}</span>
        {/if}
      </a>
    {/snippet}
  </Sidebar.MenuButton>
  {#if newsLabel}
    <Sidebar.MenuBadge aria-hidden="true">
      <span class="size-2 rounded-full bg-brand-500"></span>
    </Sidebar.MenuBadge>
  {/if}
{/snippet}

{#if prefetch && intent.active}
  {@render prefetch()}
{/if}

<Sidebar.MenuItem>
  <DropdownContextMenu.Root>
    <DropdownContextMenu.Area shouldOpen={() => menu !== undefined || !sidebar.isMobile}>
      {@render row()}
    </DropdownContextMenu.Area>
    <DropdownContextMenu.Content
      mobileAccessibleLabel={menuLabel}
      onCloseAutoFocus={(event) => {
        if (!phone.current) event.preventDefault();
      }}
    >
      <SidebarOpenInNewTabItem {href} separated={menu !== undefined} />
      {@render menu?.()}
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
</Sidebar.MenuItem>
