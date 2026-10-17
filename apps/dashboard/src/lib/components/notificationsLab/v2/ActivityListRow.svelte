<script lang="ts">
  import type { LabStack } from "$lib/components/notificationsLab/types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import LabFace from "$lib/components/notificationsLab/LabFace.svelte";
  import { REASON_GLYPHS, reasonText } from "$lib/components/notificationsLab/reasons";
  import SubjectGlyph from "$lib/components/notificationsLab/SubjectGlyph.svelte";

  interface Props {
    stack: LabStack;
    selected: boolean;
    seen: boolean;
    onselect: (event: MouseEvent) => void;
    onkeydown: (event: KeyboardEvent) => void;
  }

  const { stack, selected, seen, onselect, onkeydown }: Props = $props();

  const QUIET = "text-muted-foreground";

  const unread = $derived(!seen && stack.state === "new" && stack.newCount > 0);
  const behind = $derived(
    "person" in stack.reason && stack.reason.person.kind === "person" ? stack.reason.person : null,
  );
  const partner = $derived(stack.subject.kind === "dm" ? behind : null);
  const person = $derived(partner === null ? behind : null);
  const reasonTone = $derived(REASON_GLYPHS[stack.reason.kind].tone);
  const tone = $derived(reasonTone === QUIET ? undefined : reasonTone);
</script>

<button
  type="button"
  class={cn(
    "grid w-full grid-cols-[14px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 rounded-lg px-2.5 py-2 text-start transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    selected ? "bg-muted/70 dark:bg-muted/60" : "hover:bg-muted/40",
  )}
  aria-current={selected ? "true" : undefined}
  tabindex={selected ? 0 : -1}
  data-activity-row={stack.id}
  onclick={onselect}
  {onkeydown}
>
  <span class="flex h-5 w-3.5 items-center justify-center" data-row-icon="">
    {#if partner}
      <LabFace person={partner} class="size-3.5" />
    {:else}
      <SubjectGlyph subject={stack.subject} class={tone} />
    {/if}
  </span>
  <span
    class={cn(
      "truncate text-[13px] leading-5",
      unread ? "font-semibold" : "font-medium",
      stack.titleByMachine ? "text-foreground/75" : "text-foreground",
      unread && "text-foreground",
    )}
    data-row-title=""
  >
    {stack.title}
  </span>
  <span class="flex h-5 items-center gap-1.5 justify-self-end">
    {#if unread}
      <span class="size-1.5 rounded-full bg-brand-600 dark:bg-brand-300" aria-hidden="true"></span>
      <span class="sr-only">{m.notifications_lab_unread_label()}</span>
    {/if}
    <time class="text-[11px] tabular-nums text-muted-foreground">{stack.updatedAt}</time>
  </span>

  <span
    class="col-span-2 col-start-2 flex h-4 min-w-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground"
    data-row-reason=""
  >
    {#if person}
      <span class="flex shrink-0 items-center" data-row-face="">
        <LabFace {person} class="size-3.5" />
      </span>
    {/if}
    <span class="truncate" data-row-reason-text="">{reasonText(stack.reason)}</span>
    {#if stack.circle}
      <span class="shrink-0" aria-hidden="true">·</span>
      <span class="shrink-0">{stack.circle.emoji} {stack.circle.name}</span>
    {/if}
  </span>
</button>
