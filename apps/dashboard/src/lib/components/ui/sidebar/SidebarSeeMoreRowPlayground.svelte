<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import Eye from "@lucide/svelte/icons/eye";
  import EyeOff from "@lucide/svelte/icons/eye-off";
  import MessageSquare from "@lucide/svelte/icons/message-square";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu, Sidebar } from "@reintersect/ui";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { useAgentNoun } from "$lib/preferences";
  import SidebarSeeMoreRow from "./SidebarSeeMoreRow.svelte";

  interface Props {
    theme?: StoryTheme;
    active?: "agents" | "circles";
    news?: boolean;
  }

  const { theme, active, news = true }: Props = $props();

  const AGENT_CHATS = ["Quarterly planning notes", "Draft the launch email", "Fix flaky deploy"];
  const CIRCLES = [
    { emoji: "🌱", name: "Product" },
    { emoji: "🎨", name: "Design" },
    { emoji: "🔧", name: "Engineering" },
  ];

  const agentNoun = useAgentNoun();

  let activeHidden = $state(false);
</script>

{#snippet staticRow(label: string, leading: string | null)}
  <Sidebar.MenuItem>
    <Sidebar.MenuButton class="desktop:hover:bg-muted-foreground/25">
      {#snippet child({ props })}
        <a href="/" {...props} onclick={(event) => event.preventDefault()}>
          {#if leading === null}
            <MessageSquare />
          {:else}
            <span class="flex size-4 shrink-0 items-center justify-center">{leading}</span>
          {/if}
          <span class="min-w-0 truncate">{label}</span>
        </a>
      {/snippet}
    </Sidebar.MenuButton>
  </Sidebar.MenuItem>
{/snippet}

<PrimitiveStoryFrame {theme} width="narrow">
  <Sidebar.Provider class="min-h-0 flex-col" style="--sidebar-width: 18rem;">
    <Sidebar.Group>
      <Sidebar.GroupLabel>{m.common_labels_circles()}</Sidebar.GroupLabel>
      <Sidebar.Menu>
        {#each CIRCLES as circle (circle.name)}
          {@render staticRow(circle.name, circle.emoji)}
        {/each}
        <SidebarSeeMoreRow
          href="/circles/all"
          label={m.sidebar_circles_see_more()}
          active={active === "circles"}
          newsLabel={news ? m.circles_sidebar_hidden_activity() : undefined}
          menuLabel={m.circles_sidebar_all_circles_options()}
          testId="allCirclesRow"
        >
          {#snippet menu()}
            <DropdownContextMenu.Item onSelect={() => (activeHidden = !activeHidden)}>
              {#if activeHidden}
                <Eye class="mr-2 size-4" />
                <span>{m.circles_sidebar_show_active()}</span>
              {:else}
                <EyeOff class="mr-2 size-4" />
                <span>{m.circles_sidebar_hide_active()}</span>
              {/if}
            </DropdownContextMenu.Item>
          {/snippet}
        </SidebarSeeMoreRow>
      </Sidebar.Menu>
    </Sidebar.Group>
    <Sidebar.Group>
      <Sidebar.GroupLabel>{agentNoun.titlePlural}</Sidebar.GroupLabel>
      <Sidebar.Menu>
        {#each AGENT_CHATS as title (title)}
          {@render staticRow(title, null)}
        {/each}
        <SidebarSeeMoreRow
          href="/agents/all"
          label={m.sidebar_agents_see_more()}
          active={active === "agents"}
          testId="agentsSeeMoreRow"
        />
      </Sidebar.Menu>
    </Sidebar.Group>
  </Sidebar.Provider>
</PrimitiveStoryFrame>
