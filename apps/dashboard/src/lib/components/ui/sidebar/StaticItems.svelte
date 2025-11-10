<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import { House, Settings } from "@reintersect/ui/icons";
  import { page } from "$app/state";
  import { useZeroQuery } from "$lib/components/zero";
  import { notifications } from "@reintersect/backend/zeroSchema";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";

  const notificationsQuery = useZeroQuery((auth) =>
    notifications(auth, { memberId: auth.memberId, isRead: false })
  );
  const unreadCount = $derived(notificationsQuery.current?.length ?? 0);

  const items = $derived([
    {
      title: "Home",
      url: "/",
      icon: House,
      notificationCount: unreadCount ?? 0,
    },
    {
      title: "Settings",
      onclick: () => {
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
            isActive={item.url === "/"
              ? page.url.pathname === "/"
              : page.url.pathname.startsWith(item.url)}
          >
            {#snippet child({ props })}
              <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
              {#if item.onclick}
                <button onclick={item.onclick} {...props}>
                  <item.icon />
                  <span>{item.title}</span>
                </button>
              {:else if item.url}
                <a href={item.url} {...props}>
                  <item.icon />
                  <span>{item.title}</span>
                </a>
              {/if}
            {/snippet}
          </Sidebar.MenuButton>
          {#if item.notificationCount}
            <Sidebar.MenuBadge>{item.notificationCount}</Sidebar.MenuBadge>
          {/if}
        </Sidebar.MenuItem>
      {/each}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
