<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Collapsible, Sidebar } from "@reintersect/ui";

  interface Props {
    name: string;
    emoji: string;
    id: string;
  }

  const { name, emoji, id }: Props = $props();
</script>

<Sidebar.MenuItem>
  <Collapsible.Root>
    <Collapsible.Trigger>
      {#snippet child({ props })}
        <Sidebar.MenuButton {...props}>
          {#snippet child({ props })}
            <a href="/projects/{id}" {...props} data-sveltekit-preload-code="viewport">
              <p>{emoji}</p>
              <span>{name}</span>
            </a>
          {/snippet}
        </Sidebar.MenuButton>
      {/snippet}
    </Collapsible.Trigger>
    <Collapsible.Content>
      <Sidebar.MenuSub>
        <Sidebar.MenuSubItem>
          <Sidebar.MenuSubButton>
            <a href="/projects/{id}">{m.sidebar_projects_placeholder_sub_item()}</a>
          </Sidebar.MenuSubButton>
        </Sidebar.MenuSubItem>
      </Sidebar.MenuSub>
    </Collapsible.Content>
  </Collapsible.Root>
</Sidebar.MenuItem>
