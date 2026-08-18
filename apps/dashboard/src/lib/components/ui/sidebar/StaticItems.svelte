<script lang="ts">
  import FileText from "@lucide/svelte/icons/file-text";
  import House from "@lucide/svelte/icons/house";
  import Settings from "@lucide/svelte/icons/settings";
  import { Sidebar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { useZeroQuery } from "$lib/components/zero";
  import { useUnreadCounts } from "$lib/hooks";

  const unread = useUnreadCounts();
  const unreadCount = $derived(unread.notifications);
  const unreadCountLabel = $derived(unreadCount >= 100 ? "99+" : String(unreadCount));
  const draftsQuery = useZeroQuery(() => queries.postDrafts.mine());
  const draftCount = $derived(draftsQuery.current?.length ?? 0);
  const sidebar = Sidebar.useSidebar();

  const closeMobileSidebar = () => {
    if (sidebar.isMobile) sidebar.setOpenMobile(false);
  };

  const items = $derived([
    {
      title: "Home",
      url: "/",
      icon: House,
      badge: unreadCount > 0 ? unreadCountLabel : undefined,
    },
    ...(draftCount > 0
      ? [
          {
            title: "Drafts",
            url: "/drafts",
            icon: FileText,
            badge: draftCount >= 100 ? "99+" : String(draftCount),
          },
        ]
      : []),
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

<Sidebar.Group>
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
          {#if item.badge}
            <Sidebar.MenuBadge>{item.badge}</Sidebar.MenuBadge>
          {/if}
        </Sidebar.MenuItem>
      {/each}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
