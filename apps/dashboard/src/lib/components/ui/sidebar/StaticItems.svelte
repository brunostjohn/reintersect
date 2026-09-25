<script lang="ts">
  import FileText from "@lucide/svelte/icons/file-text";
  import House from "@lucide/svelte/icons/house";
  import Settings from "@lucide/svelte/icons/settings";
  import { m } from "@reintersect/copy/messages";
  import { Sidebar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { useZeroQuery } from "$lib/components/zero";
  import NotificationsPrefetch from "$lib/prefetches/NotificationsPrefetch.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";

  const notificationsQuery = useZeroQuery(() => queries.notifications.badge({ isArchived: false }));
  const notificationCount = $derived(notificationsQuery.current?.length ?? 0);
  const notificationIntent = usePrefetchIntent();
  const unreadNotificationLabel = $derived(
    notificationCount >= 100 ? "99+" : String(notificationCount),
  );
  const draftsQuery = useZeroQuery(() => queries.postDrafts.mine());
  const draftCount = $derived(draftsQuery.current?.length ?? 0);
  const sidebar = Sidebar.useSidebar();

  const closeMobileSidebar = () => {
    if (sidebar.isMobile) sidebar.setOpenMobile(false);
  };

  const items = $derived([
    {
      title: m.sidebar_nav_home(),
      url: "/",
      icon: House,
      badge: notificationCount > 0 ? unreadNotificationLabel : undefined,
    },
    ...(draftCount > 0
      ? [
          {
            title: m.common_labels_drafts(),
            url: "/drafts",
            icon: FileText,
            badge: draftCount >= 100 ? "99+" : String(draftCount),
          },
        ]
      : []),
    {
      title: m.common_labels_settings(),
      onclick: () => {
        closeMobileSidebar();
        goto(resolve("/settings"), {
          state: {
            settingsReturnMeToUrl: page.url.pathname,
          },
        });
      },
      icon: Settings,
      badge: undefined,
    },
  ]);
</script>

{#if notificationIntent.active}
  <NotificationsPrefetch />
{/if}

<Sidebar.Group>
  <Sidebar.GroupContent>
    <Sidebar.Menu>
      {#each items as item (item.title)}
        <Sidebar.MenuItem>
          <Sidebar.MenuButton
            class="desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25"
            isActive={item.url === "/"
              ? page.url.pathname === "/"
              : !!item.url && page.url.pathname.startsWith(item.url)}
          >
            {#snippet child({ props })}
              <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
              {#if item.onclick}
                <button onclick={item.onclick} {...props} type="button">
                  <item.icon />
                  <span>{item.title}</span>
                </button>
              {:else if item.url}
                <a
                  href={item.url}
                  {...props}
                  onclick={closeMobileSidebar}
                  {@attach item.url === "/" ? notificationIntent.attach : undefined}
                >
                  <item.icon />
                  <span>{item.title}</span>
                </a>
              {/if}
            {/snippet}
          </Sidebar.MenuButton>
          {#if item.badge}
            <Sidebar.MenuBadge>{item.badge}</Sidebar.MenuBadge>
          {/if}
        </Sidebar.MenuItem>
      {/each}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
