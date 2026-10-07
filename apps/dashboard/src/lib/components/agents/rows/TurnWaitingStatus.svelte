<script lang="ts">
  import type { ConversationTask } from "$lib/components/agents/activity/types";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { TASK_KIND_ICONS } from "$lib/components/agents/activity/taskKind";
  import { waitingLabel } from "$lib/components/agents/activity/turnWaiting";
  import { useIdleArmed } from "$lib/hooks";

  const ANNOUNCE_AFTER_MS = 100;

  interface Props {
    holders: ReadonlyArray<ConversationTask>;
    onStop?: () => void;
    class?: string;
  }

  const { holders, onStop, class: className }: Props = $props();

  const announced = useIdleArmed(ANNOUNCE_AFTER_MS);

  const first = $derived(holders[0]);
  const label = $derived(waitingLabel(holders));
  const KindIcon = $derived(first === undefined ? undefined : TASK_KIND_ICONS[first.kind]);
</script>

{#if KindIcon}
  <div
    class={cn(
      "text-muted-foreground flex h-8 max-w-full min-w-0 items-center gap-2 text-[13px] animate-in fade-in-0 duration-150 ease-out motion-reduce:animate-none",
      className,
    )}
    data-turn-waiting
  >
    <KindIcon class="size-3.5 shrink-0" aria-hidden="true" />
    <span class="min-w-0 truncate" title={label} aria-hidden="true">{label}</span>
    <span role="status" class="sr-only">{announced.current ? label : ""}</span>

    {#if onStop}
      <Button
        variant="ghost"
        size="sm"
        class="text-muted-foreground hover:text-foreground h-7 shrink-0 px-2 text-[13px]"
        onclick={onStop}
      >
        {m.common_actions_stop()}
      </Button>
    {/if}
  </div>
{/if}
