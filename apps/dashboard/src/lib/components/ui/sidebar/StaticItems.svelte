<script lang="ts">
  import House from "@lucide/svelte/icons/house";
  import Settings from "@lucide/svelte/icons/settings";
  import { queries } from "@reintersect/backend/zero";
  import { Sidebar } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { useZeroQuery } from "$lib/components/zero";

  const notificationsQuery = useZeroQuery(() =>
    queries.notifications.paginated({
      isRead: false,
      isArchived: false,
      dir: "backward",
      limit: 100,
    }),
  );
  const unreadCount = $derived(notificationsQuery.current?.length ?? 0);
  const unreadCountLabel = $derived(unreadCount >= 100 ? "99+" : String(unreadCount));
  const sidebar = Sidebar.useSidebar();

  const closeMobileSidebar = () => {
    if (sidebar.isMobile) sidebar.setOpenMobile(false);
  };

  const items = $derived([
    {
      title: "Home",
      url: "/",
      icon: House,
      notificationCount: unreadCountLabel,
    },
    {
      title: "Settings",
      onclick: () => {
        closeMobileSidebar();
        goto(resolve("/settings"), {
          state: {
            settingsReturnMeToUrl: page.url.pathname,
          },
        });
      },
      icon: Settings,
    },
  ]);
</script>

<Sidebar.Group class="desktop:no-drag">
  <Sidebar.GroupContent>
    <Sidebar.Menu>
      {#each items as item (item.title)}
        <Sidebar.MenuItem>
          <Sidebar.MenuButton
            class="desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25"
            isActive={item.url === "/"
              ? page.url.pathname === "/"
              : page.url.pathname.startsWith(item.url ?? "DEFO DOESNT START WITH THIS")}
          >
            {#snippet child({ props })}
              <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
              {#if item.onclick}
                <button onclick={item.onclick} {...props} type="button">
                  <item.icon />
                  <span>{item.title}</span>
                </button>
              {:else if item.url}
                <a href={item.url} {...props} onclick={closeMobileSidebar}>
                  <item.icon />
                  <span>{item.title}</span>
                </a>
              {/if}
            {/snippet}
          </Sidebar.MenuButton>
          {#if unreadCount > 0}
            <Sidebar.MenuBadge>{item.notificationCount}</Sidebar.MenuBadge>
          {/if}
        </Sidebar.MenuItem>
      {/each}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
