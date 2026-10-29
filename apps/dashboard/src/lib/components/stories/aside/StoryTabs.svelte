<script module lang="ts">
  const TAB_CLASS =
    "h-7 min-w-0 rounded-md border border-transparent px-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-selected:border-border/70 aria-selected:bg-background aria-selected:text-foreground dark:aria-selected:bg-muted-foreground/25 [@media(pointer:coarse)]:h-8";

  const SWITCH_KEYS: ReadonlySet<string> = new Set(["ArrowLeft", "ArrowRight", "Home", "End"]);
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { StoryScreenTab } from "./storyScreenTabParam";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import { otherStoryScreenTab, STORY_SCREEN_TABS } from "./storyScreenTabParam";

  interface Props {
    tab: StoryScreenTab;
    home: StoryScreenTab;
    panels: Readonly<Record<StoryScreenTab, string>>;
    onselect: (tab: StoryScreenTab) => void;
    class?: string;
  }

  const { tab, home, panels, onselect, class: className }: Props = $props();

  const followFocus: Attachment<HTMLButtonElement> = (node) => {
    if (tab !== home || node.dataset.storyTab !== tab) return;

    const active = document.activeElement;

    if (!(active instanceof HTMLElement) || active === node) return;
    if (active.closest("[data-story-tabs]") === null) return;

    node.focus();
  };

  const onkeydown = (event: KeyboardEvent) => {
    if (!SWITCH_KEYS.has(event.key)) return;

    event.preventDefault();

    if (event.key === "Home") onselect("story");
    else if (event.key === "End") onselect("context");
    else onselect(otherStoryScreenTab(tab));
  };
</script>

<div
  class={cn("grid w-full max-w-80 grid-cols-2 gap-0.5 rounded-lg bg-muted/[0.72] p-0.5", className)}
  role="tablist"
  aria-label={m.stories_page_tabs_label()}
  data-story-tabs={home}
>
  {#each STORY_SCREEN_TABS as option (option)}
    <button
      type="button"
      role="tab"
      class={TAB_CLASS}
      aria-selected={option === tab}
      aria-controls={panels[option]}
      tabindex={option === tab ? 0 : -1}
      data-story-tab={option}
      {@attach followFocus}
      onclick={() => onselect(option)}
      {onkeydown}
    >
      {m.stories_page_tab({ tab: option })}
    </button>
  {/each}
</div>
