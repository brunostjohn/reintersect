<script lang="ts">
  import type { DiscordWizardStep } from "$lib/components/chatImport/discord/types";
  import type { ChatImportMethod } from "$lib/components/chatImport/types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import {
    discordSegmentPosition,
    discordSegments,
  } from "$lib/components/chatImport/discord/discordWizardSteps";

  interface Props {
    step: DiscordWizardStep;
    source: ChatImportMethod;
    class?: string;
  }

  const { step, source, class: className }: Props = $props();

  const segments = $derived(discordSegments(source));
  const complete = $derived(step === "done");
  const position = $derived(discordSegmentPosition(segments, step));
  const label = $derived(segments[position]?.label ?? "");
</script>

<div class={cn("flex flex-col gap-2", className)}>
  <div
    class="flex gap-1"
    role="progressbar"
    aria-label={m.chat_import_discord_connect_progress_label()}
    aria-valuemin={1}
    aria-valuemax={segments.length}
    aria-valuenow={position + 1}
    aria-valuetext={m.chat_import_wizard_progress_valuetext({
      label,
      position: position + 1,
      total: segments.length,
    })}
  >
    {#each segments as segment, index (segment.step)}
      <div
        class={cn(
          "h-0.5 flex-1 rounded-full transition-colors duration-200 ease-out motion-reduce:transition-none",
          index < position || complete ? "bg-foreground/60" : "bg-muted",
          index === position && !complete && "bg-foreground",
        )}
      ></div>
    {/each}
  </div>

  <ol
    class="hidden gap-1 text-[11px] font-medium text-muted-foreground sm:grid"
    style:grid-template-columns={`repeat(${segments.length}, minmax(0, 1fr))`}
  >
    {#each segments as segment, index (segment.step)}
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
      total: segments.length,
    })}
  </p>
</div>
