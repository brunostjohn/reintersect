<script lang="ts">
  import type { LabEvent, LabTaskKind } from "./types";
  import AudioLines from "@lucide/svelte/icons/audio-lines";
  import Bot from "@lucide/svelte/icons/bot";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import Dot from "@lucide/svelte/icons/dot";
  import Eye from "@lucide/svelte/icons/eye";
  import Gavel from "@lucide/svelte/icons/gavel";
  import GitPullRequest from "@lucide/svelte/icons/git-pull-request";
  import ShieldQuestion from "@lucide/svelte/icons/shield-question";
  import SquareTerminal from "@lucide/svelte/icons/square-terminal";
  import { m } from "@reintersect/copy/messages";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import { cn } from "@reintersect/ui/utils";
  import { MachineText } from "$lib/components/circleChat/primitives";
  import LabFace from "./LabFace.svelte";
  import { settle } from "./labMotion";

  interface Props {
    event: LabEvent;
  }

  const { event }: Props = $props();

  const TASK_ICONS: Record<LabTaskKind, typeof Bot> = {
    subagent: Bot,
    background: SquareTerminal,
    monitor: Eye,
  };
  const TASK_NAMES: Record<LabTaskKind, () => string> = {
    subagent: () => m.agents_panel_subagent_label(),
    background: () => m.agents_panel_activity_kind_background_command(),
    monitor: () => m.agents_panel_activity_kind_monitor(),
  };
  const GLYPH = "size-3.5 text-muted-foreground";
</script>

<li
  class="grid grid-cols-[16px_minmax(0,1fr)_auto] items-start gap-x-2.5 py-1.5 text-[13px]"
  in:settle
>
  <span class="flex h-5 items-center justify-center">
    {#if event.kind === "message" || event.kind === "run"}
      <LabFace person={event.person} />
    {:else if event.kind === "status"}
      <PhaseGlyph phase={event.phase} />
    {:else if event.kind === "decision"}
      <Gavel class="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
    {:else if event.kind === "call"}
      <AudioLines class={GLYPH} aria-hidden="true" />
    {:else if event.kind === "approval"}
      <ShieldQuestion class="size-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
    {:else if event.kind === "task"}
      {@const TaskIcon = TASK_ICONS[event.task]}
      <TaskIcon class={cn(GLYPH, event.failed && "text-destructive")} aria-hidden="true" />
    {:else if event.kind === "changes"}
      <GitPullRequest class={GLYPH} aria-hidden="true" />
    {:else if event.kind === "failure"}
      <CircleAlert class="size-3.5 text-destructive" aria-hidden="true" />
    {:else}
      <Dot class={GLYPH} aria-hidden="true" />
    {/if}
  </span>

  <div class="min-w-0 leading-5">
    {#if event.kind === "message"}
      <span class="font-medium text-foreground">{event.person.name}</span>
      <span class={cn(event.toYou ? "text-foreground" : "text-foreground/75")}>{event.text}</span>
    {:else if event.kind === "run"}
      <span class="font-medium text-foreground">{event.person.name}</span>
      <MachineText wrap class="inline">{event.text}</MachineText>
    {:else if event.kind === "status"}
      {@const status = event.waitingOnYou
        ? m.circle_chat_status_waiting_on_you()
        : m.circle_chat_status_phase({ phase: event.phase })}
      <span class="text-muted-foreground">{m.notifications_lab_event_moved({ status })}</span>
    {:else if event.kind === "decision"}
      <span class="font-medium text-foreground">{m.notifications_lab_event_decision()}</span>
      <span class="text-foreground/75">{event.title}</span>
      <span class="mt-0.5 block text-pretty text-foreground/75">{event.statement}</span>
    {:else if event.kind === "call"}
      <span class="font-medium text-foreground">{event.title}</span>
      <MachineText wrap class="inline">{event.text}</MachineText>
    {:else if event.kind === "approval"}
      <span class="font-medium text-foreground">{m.notifications_lab_event_approval()}</span>
      <span class="text-foreground/75">{event.tool}</span>
      <code
        class="mt-1 block w-fit max-w-full truncate rounded-md bg-muted/60 px-1.5 py-0.5 font-mono text-xs text-foreground"
        >{event.detail}</code
      >
    {:else if event.kind === "task"}
      <span class="font-medium text-foreground">{TASK_NAMES[event.task]()}</span>
      <MachineText wrap class="inline">{event.text}</MachineText>
    {:else if event.kind === "changes"}
      <span class="font-medium text-foreground">
        {m.notifications_lab_event_changes({ count: event.files })}
      </span>
      <span class="tabular-nums text-muted-foreground">
        <span class="text-emerald-600 dark:text-emerald-400">+{event.added}</span>
        <span class="text-destructive">−{event.removed}</span>
      </span>
      {#if event.pullRequest}
        <span class="text-foreground/75">· {event.pullRequest}</span>
      {/if}
    {:else if event.kind === "failure"}
      <span class="text-foreground/75">{event.text}</span>
    {:else}
      <span class="text-foreground/75">{event.text}</span>
    {/if}
  </div>

  <span class="text-[11px] leading-5 tabular-nums text-muted-foreground">{event.at}</span>
</li>
