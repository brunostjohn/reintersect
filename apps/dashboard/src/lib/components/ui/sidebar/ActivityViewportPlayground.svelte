<script lang="ts">
  import { cn, Sidebar } from "@reintersect/ui";
  import ActivityViewport from "./ActivityViewport.svelte";

  interface Props {
    state?: "populated" | "ambient" | "fold" | "empty" | "loading" | "error";
    frame?: "panel" | "phone";
  }

  const { state = "populated", frame = "panel" }: Props = $props();

  const FOLD_ROW = 19;

  const rows = Array.from({ length: 24 }, (_, index) => ({
    id: `circle:${index}`,
    title: ["Ship the ship", "General", "Investor Updates", "Random", "Glaze", "Pre-Seed"][
      index % 6
    ],
    unread: index === 2 || index === 20,
    ambient: index === 0 || index === 12 || index === 23,
    fold: index === FOLD_ROW,
  }));
</script>

<div
  class={cn(
    "flex w-72 flex-col rounded-xl bg-background text-foreground",
    frame === "phone" ? "h-[820px]" : "h-[520px]",
  )}
>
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
            {@const unread = state === "fold" ? row.fold : state === "populated" && row.unread}
            {@const ambient =
              state !== "fold" && (row.ambient || (state === "ambient" && row.unread))}
            <Sidebar.MenuItem
              data-sidebar-activity={row.id}
              data-sidebar-unread={unread}
              data-sidebar-ambient={ambient}
            >
              <Sidebar.MenuButton>{row.title}</Sidebar.MenuButton>
              {#if unread}
                <Sidebar.MenuBadge>3</Sidebar.MenuBadge>
              {:else if ambient}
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
