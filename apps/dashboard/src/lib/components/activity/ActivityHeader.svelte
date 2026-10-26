<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ActivityFilter } from "./types";
  import BellDot from "@lucide/svelte/icons/bell-dot";
  import { m } from "@reintersect/copy/messages";
  import { Button, IsPhone, Tooltip } from "@reintersect/ui";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    filter: ActivityFilter;
    actions?: Snippet;
    onfilter: (filter: ActivityFilter) => void;
  }

  const { filter, actions, onfilter }: Props = $props();

  const phone = new IsPhone();

  const unread = $derived(filter === "unread");
  const label = $derived(unread ? m.activity_show_all() : m.activity_show_unread_only());
</script>

<header class="flex h-12 items-center gap-2" data-activity-list-header="">
  <h1 class="min-w-0 flex-1 truncate text-lg font-semibold leading-7 tracking-tight">
    {m.activity_title()}
  </h1>
  <div class="flex shrink-0 items-center gap-0.5">
    <Tooltip.Root disabled={phone.current}>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            aria-pressed={unread}
            aria-label={label}
            class={cn(
              "size-7 shrink-0 rounded-full",
              unread
                ? "bg-foreground/10 text-foreground ring-1 ring-foreground/20 hover:bg-foreground/15"
                : "text-muted-foreground hover:text-foreground",
            )}
            data-activity-filter="unread"
            onclick={() => onfilter(unread ? "all" : "unread")}
          >
            <BellDot class="size-4" strokeWidth={unread ? 2.25 : 2} />
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content>{label}</Tooltip.Content>
    </Tooltip.Root>
    {@render actions?.()}
  </div>
</header>
