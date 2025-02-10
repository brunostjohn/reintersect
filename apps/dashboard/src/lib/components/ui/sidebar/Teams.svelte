<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import { Plus, PlusCircle } from "@reintersect/ui/icons";
  import TeamsCollapsible from "./TeamsCollapsible.svelte";

  const items = [
    {
      title: "Leadership",
      id: "1",
      icon: "🧑‍✈️",
    },
    {
      title: "Design",
      id: "2",
      icon: "🖥️",
    },
    {
      title: "Marketing",
      id: "3",
      icon: "✨",
    },
    {
      title: "Dealflow",
      id: "4",
      icon: "💰",
    },
  ];
</script>

<Sidebar.Group>
  <Sidebar.GroupLabel class="font-semibold uppercase">Teams</Sidebar.GroupLabel>
  <Sidebar.GroupAction title="Add Team">
    <Plus /> <span class="sr-only">Add Team</span>
  </Sidebar.GroupAction>
  <Sidebar.GroupContent>
    <Sidebar.Menu>
      {#each items as item (item.title)}
        <TeamsCollapsible name={item.title} emoji={item.icon} id={item.id} />
      {/each}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
