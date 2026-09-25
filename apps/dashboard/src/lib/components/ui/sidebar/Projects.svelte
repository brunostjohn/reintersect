<script lang="ts">
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { Dialog, Sidebar } from "@reintersect/ui";
  import ProjectCollapsible from "$lib/components/ui/sidebar/ProjectCollapsible.svelte";

  const items = [
    {
      title: m.sidebar_projects_placeholder_thesis(),
      id: "1",
      icon: "🚀",
    },
    {
      title: m.sidebar_projects_placeholder_investments(),
      id: "2",
      icon: "💰",
    },
  ];
</script>

<Sidebar.Group>
  <Sidebar.GroupLabel class="font-semibold uppercase"
    >{m.sidebar_projects_heading()}</Sidebar.GroupLabel
  >
  <Dialog.Root>
    <Dialog.Trigger>
      {#snippet child({ props })}
        <Sidebar.GroupAction {...props} title={m.sidebar_projects_add()}>
          <Plus /> <span class="sr-only">{m.sidebar_projects_add()}</span>
        </Sidebar.GroupAction>
      {/snippet}
    </Dialog.Trigger>
    <Dialog.Content> <Dialog.Title>{m.sidebar_projects_add()}</Dialog.Title> </Dialog.Content>
  </Dialog.Root>
  <Sidebar.GroupContent>
    <Sidebar.Menu>
      {#each items as item (item.title)}
        <ProjectCollapsible name={item.title} emoji={item.icon} id={item.id} />
      {/each}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
