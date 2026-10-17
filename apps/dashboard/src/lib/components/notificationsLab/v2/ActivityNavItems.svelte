<script lang="ts">
  import Bell from "@lucide/svelte/icons/bell";
  import House from "@lucide/svelte/icons/house";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";

  type NavPlace = "home" | "activity";

  interface Props {
    needsYou: number;
    active: NavPlace;
  }

  const { needsYou, active }: Props = $props();

  const CAP = 9;

  const label = $derived(needsYou > CAP ? m.notifications_lab_badge_cap() : String(needsYou));
  const items = $derived([
    { id: "home" as const, icon: House, title: m.sidebar_nav_home(), count: 0 },
    {
      id: "activity" as const,
      icon: Bell,
      title: m.notifications_lab_activity_title(),
      count: needsYou,
    },
  ]);
</script>

<ul class="flex flex-col gap-0.5">
  {#each items as item (item.id)}
    <li>
      <button
        type="button"
        class={cn(
          "flex h-8 w-full items-center gap-2 rounded-md p-2 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent",
          active === item.id && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
        )}
        aria-current={active === item.id ? "page" : undefined}
      >
        <item.icon class="size-4 shrink-0" aria-hidden="true" />
        <span class="min-w-0 flex-1 truncate text-start">{item.title}</span>
        {#if item.count > 0}
          <span
            class="flex h-5 min-w-5 items-center justify-center rounded-md px-1 text-xs font-medium tabular-nums text-muted-foreground"
          >
            <span aria-hidden="true">{label}</span>
            <span class="sr-only"
              >{m.notifications_lab_summary_needs_you({ count: item.count })}</span
            >
          </span>
        {/if}
      </button>
    </li>
  {/each}
</ul>
