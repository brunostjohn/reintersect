<script lang="ts">
  import type { StoryChipView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Option } from "effect";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { storyOutsideLead, storyPhaseLabel } from "./storyRows";

  interface Props {
    chip: StoryChipView;
    labelClass?: string;
    class?: string;
  }

  const { chip, labelClass, class: className }: Props = $props();

  const auth = useAuthContext();

  const waitsOnViewer = $derived(Array.contains(chip.waitingOnMemberIds, auth.memberId));
  const label = $derived(storyPhaseLabel({ ...chip, viewerId: auth.memberId }));
  const lead = $derived(
    Option.getOrUndefined(storyOutsideLead({ ...chip, viewerId: auth.memberId })),
  );
</script>

<span
  class={cn(
    "inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[13px] leading-5",
    chip.personSet || waitsOnViewer ? "text-foreground/80" : "text-muted-foreground",
    className,
  )}
  data-story-phase={chip.phase}
>
  <PhaseGlyph phase={chip.phase} />
  <span class={cn("min-w-0 truncate", labelClass)} data-story-phase-label="">{label}</span>
  {#if lead}
    <span class={cn("shrink-0 text-muted-foreground", labelClass)} data-story-phase-external="">
      {m.people_external_mark()}
    </span>
    {#if lead.probable}
      <span class={cn("shrink-0 text-muted-foreground", labelClass)} data-story-phase-probable="">
        {m.people_probably_mark()}
      </span>
    {/if}
  {/if}
</span>
