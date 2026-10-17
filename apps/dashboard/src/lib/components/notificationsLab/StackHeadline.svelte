<script lang="ts">
  import type { Snippet } from "svelte";
  import type { LabStack } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { MachineText } from "$lib/components/circleChat/primitives";
  import ReasonMark from "./ReasonMark.svelte";
  import { reasonText } from "./reasons";
  import SubjectGlyph from "./SubjectGlyph.svelte";

  interface Props {
    stack: LabStack;
    unread: boolean;
    snoozed: boolean;
    compact: boolean;
    actions?: Snippet;
  }

  const { stack, unread, snoozed, compact, actions }: Props = $props();

  const quiet = $derived(snoozed || stack.state === "muted");
  const statusLabel = $derived.by(() => {
    if (stack.subject.kind !== "conversation") return null;
    if (stack.subject.waitingOnYou) return m.circle_chat_status_waiting_on_you();

    return m.circle_chat_status_phase({ phase: stack.subject.phase });
  });
</script>

<span class="flex h-5 items-center justify-center">
  <SubjectGlyph subject={stack.subject} />
</span>
<div class="flex min-w-0 items-start gap-2">
  <h3
    class={cn(
      "min-w-0 flex-1 text-pretty text-sm leading-5",
      compact ? "truncate" : "line-clamp-2",
      unread ? "font-semibold" : "font-medium",
      stack.titleByMachine ? "text-foreground/75" : "text-foreground",
      quiet && "text-muted-foreground",
    )}
  >
    {stack.title}
    {#if statusLabel}
      <span class="sr-only">, {statusLabel}</span>
    {/if}
  </h3>
  <span
    class={cn(
      "flex h-5 shrink-0 items-center gap-1.5 text-muted-foreground",
      actions &&
        "group-hover/stack:hidden group-focus-within/stack:hidden [@media(hover:none)]:hidden",
    )}
  >
    {#if unread}
      <span class="size-1.5 rounded-full bg-brand-600 dark:bg-brand-300" aria-hidden="true"></span>
      <span class="sr-only">{m.notifications_lab_unread_label()}</span>
    {/if}
    <time class="text-[11px] tabular-nums">{stack.updatedAt}</time>
  </span>
  {#if actions}
    <span
      class="-my-0.5 hidden shrink-0 group-hover/stack:flex group-focus-within/stack:flex [@media(hover:none)]:flex"
    >
      {@render actions()}
    </span>
  {/if}
</div>

<span class="mt-0.5 flex h-5 items-center justify-center">
  <ReasonMark {stack} {snoozed} />
</span>
<p class="mt-0.5 flex h-5 min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
  {#if snoozed}
    <span class="truncate">
      {stack.snoozedUntil
        ? m.notifications_lab_snoozed_until({ when: stack.snoozedUntil })
        : m.notifications_lab_snoozed_just_now()}
    </span>
  {:else}
    <span class="truncate text-foreground/80">{reasonText(stack.reason)}</span>
  {/if}
  {#if stack.circle}
    <span class="shrink-0" aria-hidden="true">·</span>
    <span class="shrink-0 truncate">{stack.circle.emoji} {stack.circle.name}</span>
  {/if}
</p>

{#if stack.whereItStands}
  <MachineText
    wrap={!compact}
    class={cn("col-start-2 mt-1 text-[13px] leading-5", !compact && "line-clamp-2")}
  >
    {stack.whereItStands}
  </MachineText>
{/if}
