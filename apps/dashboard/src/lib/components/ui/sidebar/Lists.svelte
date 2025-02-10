<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import { Plus, PlusCircle } from "@reintersect/ui/icons";

  const items = [
    {
      title: "Potential Dealflow",
      url: "#",
      icon: "🤝",
    },
    {
      title: "2025 Targets",
      url: "#",
      icon: "📈",
    },
  ];
</script>

<Sidebar.Group>
  <Sidebar.GroupLabel class="font-semibold uppercase">My Lists</Sidebar.GroupLabel>
  <Sidebar.GroupAction title="Add List">
    <Plus /> <span class="sr-only">Add List</span>
  </Sidebar.GroupAction>
  <Sidebar.GroupContent>
    <Sidebar.Menu>
      {#each items as item (item.title)}
        <Sidebar.MenuItem>
          <Sidebar.MenuButton>
            {#snippet child({ props })}
              <a href={item.url} {...props}>
                <p>{item.icon}</p>
                <span>{item.title}</span>
              </a>
            {/snippet}
          </Sidebar.MenuButton>
        </Sidebar.MenuItem>
      {/each}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
