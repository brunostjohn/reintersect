<script lang="ts">
  import type { HomeBriefSection } from "@reintersect/effect/schema";
  import type { HomeBriefGroup } from "./homeLines";
  import ThumbsDown from "@lucide/svelte/icons/thumbs-down";
  import ThumbsUp from "@lucide/svelte/icons/thumbs-up";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Skeleton, Tooltip } from "@reintersect/ui";
  import { fade } from "svelte/transition";
  import HomeLineItem from "./HomeLineItem.svelte";
  import { settle } from "./homeMotion";

  interface Props {
    sinceLabel: string;
    ready: boolean;
    groups: ReadonlyArray<HomeBriefGroup>;
    useful: boolean | null;
    oncaughtup: () => void;
    onfeedback: (useful: boolean) => void;
  }

  const { sinceLabel, ready, groups, useful, oncaughtup, onfeedback }: Props = $props();

  const TOOLTIP_DELAY_MS = 750;
  const SKELETON_WIDTHS = ["w-11/12", "w-3/4", "w-5/6", "w-2/3"];
  const THUMB = "size-7 rounded-full";

  const sectionTitle = (section: HomeBriefSection) => {
    if (section === "agents") return m.home_brief_section_agents();
    if (section === "moved") return m.home_brief_section_moved();

    return m.circle_chat_status_phase({ phase: section });
  };
</script>

<section
  class="flex flex-col gap-4 rounded-xl border border-border/70 px-4 py-3.5"
  aria-label={m.home_brief_title()}
  aria-busy={!ready}
  data-home-brief={ready ? "ready" : "pending"}
>
  <header class="flex items-start gap-3">
    <div class="min-w-0 flex-1">
      <h2 class="text-[15px] font-semibold leading-6 text-foreground">{m.home_brief_title()}</h2>
      <p class="text-[13px] text-muted-foreground">{sinceLabel}</p>
    </div>
    <Tooltip.Root delayDuration={TOOLTIP_DELAY_MS}>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            class="-me-1.5 -mt-0.5 size-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
            aria-label={m.home_brief_caught_up()}
            onclick={oncaughtup}
          >
            <X class="size-4" />
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content>{m.home_brief_caught_up()}</Tooltip.Content>
    </Tooltip.Root>
  </header>

  <div class="grid">
    {#if ready}
      <div class="flex flex-col gap-4 [grid-area:1/1]" in:settle>
        {#each groups as group (group.section)}
          <div class="flex flex-col">
            <h3 class="text-[13px] font-medium text-foreground">{sectionTitle(group.section)}</h3>
            <div class="flex flex-col divide-y divide-border/50">
              {#each group.lines as line (line.id)}
                <HomeLineItem {line} />
              {/each}
            </div>
          </div>
        {/each}

        <div class="flex items-center gap-1 text-xs text-muted-foreground">
          <span class="me-1">{m.home_brief_feedback()}</span>
          <Button
            variant="ghost"
            size="icon"
            class={cn(THUMB, useful === true && "bg-muted text-foreground")}
            aria-label={m.home_brief_useful()}
            aria-pressed={useful === true}
            onclick={() => onfeedback(true)}
          >
            <ThumbsUp class="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            class={cn(THUMB, useful === false && "bg-muted text-foreground")}
            aria-label={m.home_brief_not_useful()}
            aria-pressed={useful === false}
            onclick={() => onfeedback(false)}
          >
            <ThumbsDown class="size-3.5" />
          </Button>
        </div>
      </div>
    {:else}
      <div
        class="flex flex-col gap-3 py-1 [grid-area:1/1]"
        role="status"
        out:fade={{ duration: 160 }}
      >
        <span class="sr-only">{m.home_brief_writing()}</span>
        <Skeleton class="h-3.5 w-24" />
        {#each SKELETON_WIDTHS as width (width)}
          <Skeleton class={cn("h-4", width)} />
        {/each}
      </div>
    {/if}
  </div>
</section>
