<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import ActivityViewport from "./ActivityViewport.svelte";

  interface Props {
    state?: "populated" | "ambient" | "empty" | "loading" | "error";
  }

  const { state = "populated" }: Props = $props();

  const rows = Array.from({ length: 24 }, (_, index) => ({
    id: `circle:${index}`,
    title: ["Ship the ship", "General", "Investor Updates", "Random", "Glaze", "Pre-Seed"][
      index % 6
    ],
    unread: index === 2 || index === 20,
    ambient: index === 0 || index === 12 || index === 23,
  }));
</script>

<div class="flex h-[520px] w-72 flex-col rounded-xl bg-background text-foreground">
  <div class="p-4 text-sm font-semibold">Reintersect</div>
  <ActivityViewport>
    {#if state === "loading"}
      <p class="p-4 text-sm text-muted-foreground" role="status">Loading circles…</p>
    {:else if state === "error"}
      <p class="p-4 text-sm text-muted-foreground" role="alert">Circles couldn’t load.</p>
    {:else if state === "empty"}
      <p class="p-4 text-sm text-muted-foreground">No circles yet.</p>
    {:else}
      <Sidebar.Group>
        <Sidebar.GroupLabel>Circles</Sidebar.GroupLabel>
        <Sidebar.Menu>
          {#each rows as row (row.id)}
            <Sidebar.MenuItem
              data-sidebar-activity={row.id}
              data-sidebar-unread={state === "populated" && row.unread}
              data-sidebar-ambient={row.ambient || (state === "ambient" && row.unread)}
            >
              <Sidebar.MenuButton>{row.title}</Sidebar.MenuButton>
              {#if state === "populated" && row.unread}
                <Sidebar.MenuBadge>3</Sidebar.MenuBadge>
              {:else if row.ambient || (state === "ambient" && row.unread)}
                <Sidebar.MenuBadge
                  ><span class="size-2 rounded-full bg-brand-500"></span></Sidebar.MenuBadge
                >
              {/if}
            </Sidebar.MenuItem>
          {/each}
        </Sidebar.Menu>
      </Sidebar.Group>
    {/if}
  </ActivityViewport>
  <div class="p-4 text-sm">Austin Powers</div>
</div>
