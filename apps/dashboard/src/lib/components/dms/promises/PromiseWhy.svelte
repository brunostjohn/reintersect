<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PromiseMachineChange } from "./promiseMachine";
  import type { PromiseState } from "./promises";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import StatusWhy from "$lib/components/circleChat/primitives/StatusWhy.svelte";
  import PromiseWhySummary from "./PromiseWhySummary.svelte";
  import { usePromiseCited } from "./promiseCited.svelte";

  interface Props {
    text: string;
    state: PromiseState;
    dueAt: number | null;
    change: PromiseMachineChange;
    now: number;
    class?: string;
    onjump?: (messageId: string) => void;
    children: Snippet;
  }

  const {
    text,
    state: promiseState,
    dueAt,
    change,
    now,
    class: className,
    onjump,
    children,
  }: Props = $props();

  let whyOpen = $state(false);

  const cited = usePromiseCited(() => (whyOpen ? change.cited : undefined));
</script>

<StatusWhy
  bind:open={whyOpen}
  label={m.dm_extras_promise_why_label()}
  cited={cited.current}
  {onjump}
>
  {#snippet summary()}
    <PromiseWhySummary {text} state={promiseState} {change} {dueAt} {now} />
  {/snippet}

  {#snippet trigger(triggerProps)}
    <button
      {...triggerProps}
      type="button"
      class={cn(
        "relative inline-flex min-w-0 items-center gap-1 transition-colors before:absolute before:-inset-y-1 before:inset-x-0 before:content-[''] hover:text-foreground/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
      data-promise-why-trigger={change.kind}
    >
      {@render children()}
    </button>
  {/snippet}
</StatusWhy>
