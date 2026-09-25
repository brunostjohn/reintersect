<script lang="ts">
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { Sidebar } from "@reintersect/ui";

  const items = [
    {
      title: m.sidebar_lists_placeholder_dealflow(),
      url: "#",
      icon: "🤝",
    },
    {
      title: m.sidebar_lists_placeholder_targets(),
      url: "#",
      icon: "📈",
    },
  ];
</script>

<Sidebar.Group>
  <Sidebar.GroupLabel class="font-semibold uppercase"
    >{m.sidebar_lists_heading()}</Sidebar.GroupLabel
  >
  <Sidebar.GroupAction title={m.sidebar_lists_add()}>
    <Plus /> <span class="sr-only">{m.sidebar_lists_add()}</span>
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
