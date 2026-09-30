<script lang="ts">
  import type { InviteEmailChipState } from "./useInviteEmailChips.svelte";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Badge } from "@reintersect/ui";
  import { cubicOut } from "svelte/easing";

  interface Props {
    chip: InviteEmailChipState;
    selected: boolean;
    onRemove: (chip: InviteEmailChipState) => void;
    class?: string;
  }

  const FADE_EXIT_PROGRESS_RATIO = 0.7;
  const COLLAPSE_EXIT_PROGRESS_START = 0.6;
  const COLLAPSE_EXIT_PROGRESS_RATIO = 0.4;
  const EXIT_SCALE_DELTA = 0.08;
  const MAX_BLUR_PX = 6;
  const STATUS_TONE_CLASSES = {
    rejected:
      "border-destructive/60 bg-destructive/15 text-destructive hover:border-destructive hover:bg-destructive/25",
    member: "border-transparent bg-primary/10 text-foreground",
    valid: "border border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80",
  };

  const { chip, selected, onRemove, class: className }: Props = $props();

  const chipRemoval = ({ offsetWidth }: HTMLElement) => ({
    duration: 260,
    easing: cubicOut,
    css: (t: number) => {
      const exitProgress = 1 - t;
      const fadeProgress = Math.min(exitProgress / FADE_EXIT_PROGRESS_RATIO, 1);
      const collapseProgress = Math.max(
        0,
        (exitProgress - COLLAPSE_EXIT_PROGRESS_START) / COLLAPSE_EXIT_PROGRESS_RATIO,
      );
      const opacity = 1 - fadeProgress;
      const scale = 1 - fadeProgress * EXIT_SCALE_DELTA;
      const widthScale = 1 - collapseProgress;

      return `width: ${offsetWidth * widthScale}px; filter: blur(${fadeProgress * MAX_BLUR_PX}px); opacity: ${opacity}; transform: scale(${scale});`;
    },
  });
</script>

<div class="max-w-full min-w-0 overflow-hidden sm:max-w-[24rem]" out:chipRemoval>
  <Badge
    variant={chip.status === "rejected" ? "outline" : "secondary"}
    class={[
      "flex max-w-full select-none items-center gap-1.5 rounded-full py-0.5 pl-2.5 pr-1.5 text-xs font-medium transition-colors",
      STATUS_TONE_CLASSES[chip.status],
      selected &&
        (chip.status === "rejected"
          ? "border-destructive bg-destructive/30"
          : "border-border bg-secondary/70"),
      className,
    ]}
  >
    <span class="min-w-0 truncate">{chip.email}</span>
    {#if chip.status === "member"}
      <span class="text-[11px] text-muted-foreground">
        {m.settings_workspace_invite_chip_add_to_circle()}
      </span>
    {/if}
    <button
      type="button"
      aria-label={chip.status === "rejected"
        ? m.settings_workspace_invite_chip_remove_invalid({ email: chip.email })
        : m.settings_workspace_invite_chip_remove({ email: chip.email })}
      class={[
        "shrink-0 rounded-full p-0.5",
        chip.status === "rejected" ? "hover:bg-destructive/20" : "hover:bg-foreground/10",
      ]}
      onclick={() => onRemove(chip)}
    >
      <X class="size-3.5" />
    </button>
  </Badge>
</div>
