<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import { House, Inbox, Search, Settings, MessageCircle } from "@reintersect/ui/icons";
  import { SettingsDialog } from "../settings";

  const items = [
    {
      title: "Home",
      url: "#",
      icon: House,
    },
    {
      title: "Messages",
      url: "/messages",
      icon: MessageCircle,
      notificationCount: 2,
    },
    {
      title: "Notifications",
      url: "#",
      icon: Inbox,
      notificationCount: 3,
    },
    {
      title: "Search",
      url: "#",
      icon: Search,
    },
  ];
</script>

<Sidebar.Group>
  <Sidebar.GroupContent>
    <Sidebar.Menu>
      {#each items as item (item.title)}
        <Sidebar.MenuItem>
          <Sidebar.MenuButton>
            {#snippet child({ props })}
              <a href={item.url} {...props}>
                <item.icon />
                <span>{item.title}</span>
              </a>
            {/snippet}
          </Sidebar.MenuButton>
          {#if item.notificationCount}
            <Sidebar.MenuBadge>{item.notificationCount}</Sidebar.MenuBadge>
          {/if}
        </Sidebar.MenuItem>
      {/each}
      <SettingsDialog />
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
