<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import { Plus, PlusCircle } from "@reintersect/ui/icons";
  import ProjectCollapsible from "./ProjectCollapsible.svelte";

  const items = [
    {
      title: "Fund Thesis",
      id: "1",
      icon: "🚀",
    },
    {
      title: "New Investments",
      id: "2",
      icon: "💰",
    },
  ];
</script>

<Sidebar.Group>
  <Sidebar.GroupLabel class="font-semibold uppercase">Projects</Sidebar.GroupLabel>
  <Sidebar.GroupAction title="Add Project">
    <Plus /> <span class="sr-only">Add Project</span>
  </Sidebar.GroupAction>
  <Sidebar.GroupContent>
    <Sidebar.Menu>
      {#each items as item (item.title)}
        <ProjectCollapsible name={item.title} emoji={item.icon} id={item.id} />
      {/each}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
