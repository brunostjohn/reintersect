<script lang="ts">
  import type { ChatImportWizardStep } from "$lib/components/chatImport/types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { SLACK_WIZARD_SEGMENTS, segmentPosition } from "$lib/components/chatImport/wizardSteps";

  interface Props {
    step: ChatImportWizardStep;
    class?: string;
  }

  const { step, class: className }: Props = $props();

  const position = $derived(segmentPosition(step));
  const complete = $derived(step === "done");
  const label = $derived(SLACK_WIZARD_SEGMENTS[position].label);
</script>

<div class={cn("flex flex-col gap-2", className)}>
  <div
    class="flex gap-1"
    role="progressbar"
    aria-label={m.chat_import_wizard_progress_label()}
    aria-valuemin={1}
    aria-valuemax={SLACK_WIZARD_SEGMENTS.length}
    aria-valuenow={position + 1}
    aria-valuetext={m.chat_import_wizard_progress_valuetext({
      label,
      position: position + 1,
      total: SLACK_WIZARD_SEGMENTS.length,
    })}
  >
    {#each SLACK_WIZARD_SEGMENTS as segment, index (segment.step)}
      <div
        class={cn(
          "h-0.5 flex-1 rounded-full transition-colors duration-200 ease-out motion-reduce:transition-none",
          index < position || complete ? "bg-foreground/60" : "bg-muted",
          index === position && !complete && "bg-foreground",
        )}
      ></div>
    {/each}
  </div>

  <ol class="hidden grid-cols-6 gap-1 text-[11px] font-medium text-muted-foreground sm:grid">
    {#each SLACK_WIZARD_SEGMENTS as segment, index (segment.step)}
      <li
        class={cn("truncate", index === position && "text-foreground")}
        aria-current={index === position ? "step" : undefined}
      >
        {segment.label}
      </li>
    {/each}
  </ol>

  <p class="text-[11px] font-medium text-muted-foreground tabular-nums sm:hidden">
    {m.chat_import_wizard_progress_position({
      label,
      position: position + 1,
      total: SLACK_WIZARD_SEGMENTS.length,
    })}
  </p>
</div>
