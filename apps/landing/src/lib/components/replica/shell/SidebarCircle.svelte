<script module lang="ts">
  import type { LucideIconId } from "$lib/components/Icon.svelte";

  type SubView = "chat" | "conversations";

  const SUB_VIEWS: readonly { view: SubView; icon: LucideIconId }[] = [
    { view: "chat", icon: "messages-square" },
    { view: "conversations", icon: "rows-3" },
  ];

  const ROW_CLASS =
    "peer/menu-button flex h-7 w-full items-center gap-2 overflow-hidden rounded-md p-2 py-1 text-left text-sm [&>span:last-child]:truncate";

  const SUB_BUTTON_CLASS =
    "flex h-7 min-w-0 -translate-x-px items-center gap-2 overflow-hidden rounded-md px-2 text-sm text-sidebar-foreground [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-sidebar-accent-foreground";
</script>

<script lang="ts">
  import type { ReplicaLens } from "$lib/components/replica/types";
  import type { StoryCircle } from "$lib/story/types";
  import Icon from "$lib/components/Icon.svelte";
  import { CHROME } from "$lib/components/replica/base/chrome";
  import { TARGETS } from "$lib/components/replica/targets";

  interface Props {
    circle: StoryCircle;
    active: boolean;
    lens: ReplicaLens;
    unread: number;
    waitingOnYou: number;
  }

  const { circle, active, lens, unread, waitingOnYou }: Props = $props();

  const notify = $derived(unread > 0);
  const badge = $derived(!active && notify);
  const currentView = $derived<SubView>(lens === "board" ? "conversations" : "chat");
</script>

<li class="relative" data-demo={TARGETS.circle(circle.id)} data-sidebar-circle={circle.id}>
  <div class="group/menu-item relative">
    <span class={[ROW_CLASS, badge && "pr-8"]}>
      <span class="flex size-4 shrink-0 items-center justify-center">{circle.emoji}</span>
      <span class={["min-w-0 overflow-hidden whitespace-nowrap", notify && "font-medium"]}>
        {circle.name}
      </span>
    </span>

    {#if badge}
      <span
        class="pointer-events-none absolute right-1 top-1 flex h-5 min-w-5 select-none items-center justify-center rounded-md px-1 text-xs font-medium tabular-nums text-sidebar-foreground"
      >
        {unread}
      </span>
    {/if}
  </div>

  {#if active}
    <ul
      class="ml-3.5 mt-px flex min-w-0 translate-x-px flex-col gap-px border-l border-l-transparent pl-2.5"
    >
      {#each SUB_VIEWS as item (item.view)}
        {@const current = item.view === currentView}
        <li>
          <span
            class={[
              SUB_BUTTON_CLASS,
              current && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
            ]}
            data-active={current}
            data-demo={TARGETS.subnav(item.view)}
          >
            <Icon id={item.icon} size={16} />
            <span class="min-w-0 flex-1 truncate">{CHROME.lens[item.view]}</span>
            {#if item.view === "chat" && notify}
              <span class="shrink-0 text-xs font-medium tabular-nums">{unread}</span>
            {:else if item.view === "conversations" && waitingOnYou > 0}
              <span class="shrink-0 text-xs tabular-nums text-muted-foreground"
                >{waitingOnYou}</span
              >
            {/if}
          </span>
        </li>
      {/each}
    </ul>
  {/if}
</li>
