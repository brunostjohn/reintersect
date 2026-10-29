<script lang="ts">
  import type { StoryPhase } from "@reintersect/effect/schema";
  import CheckIcon from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { STORY_PHASES } from "@reintersect/effect/schema";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { withStoriesPhase } from "./storiesPage";

  interface Props {
    phase: StoryPhase | undefined;
  }

  const ANY = "any";

  const { phase }: Props = $props();

  const phaseLabel = (value: StoryPhase) => m.circle_chat_status_phase({ phase: value });

  const selectedLabel = $derived(
    phase === undefined ? m.stories_phase_filter() : phaseLabel(phase),
  );
  const triggerLabel = $derived(
    m.stories_phase_filter_trigger({
      status: phase === undefined ? m.stories_phase_filter_any() : phaseLabel(phase),
    }),
  );

  const choose = (next: StoryPhase | undefined) => {
    void goto(withStoriesPhase(page.url, next), {
      replaceState: true,
      noScroll: true,
      keepFocus: true,
    });
  };
</script>

{#snippet radio(value: string, label: string, next: StoryPhase | undefined)}
  <DropdownContextMenu.RadioItem {value} class="gap-2" onSelect={() => choose(next)}>
    {#snippet children({ checked })}
      {#if next}
        <PhaseGlyph phase={next} />
      {/if}
      <span class="min-w-0 flex-1 truncate">{label}</span>
      <CheckIcon class={cn("size-4 shrink-0", !checked && "text-transparent")} />
    {/snippet}
  </DropdownContextMenu.RadioItem>
{/snippet}

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          aria-label={triggerLabel}
          class={cn(
            "h-8 shrink-0 gap-1.5 rounded-md border border-border/70 px-2.5 text-[13px] font-medium hover:border-border [@media(pointer:coarse)]:h-9",
            phase === undefined ? "text-foreground/80" : "bg-muted text-foreground",
          )}
          data-stories-phase={phase ?? ANY}
        >
          <span class="max-w-[9rem] truncate">{selectedLabel}</span>
          <ChevronDown class="size-3.5 text-muted-foreground" aria-hidden="true" />
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.stories_phase_filter_label()}
    dropdownAlign="end"
    dropdownSideOffset={6}
    dropdownClass="min-w-48"
  >
    <DropdownContextMenu.RadioGroup value={phase ?? ANY}>
      {@render radio(ANY, m.stories_phase_filter_any(), undefined)}
      <DropdownContextMenu.Separator />
      {#each STORY_PHASES as option (option)}
        {@render radio(option, phaseLabel(option), option)}
      {/each}
    </DropdownContextMenu.RadioGroup>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
