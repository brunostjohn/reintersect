<script lang="ts">
  import type { PromiseMachineChange } from "./promiseMachine";
  import type { PromiseState } from "./promises";
  import { useTimestamp } from "@reintersect/ui";
  import { PROMISE_GLYPHS } from "./promiseChipParts";
  import { promiseMachineLabel, promiseRemovalReason } from "./promises";

  interface Props {
    text: string;
    state: PromiseState;
    change: PromiseMachineChange;
    dueAt: number | null;
    now: number;
  }

  const { text, state: promiseState, change, dueAt, now }: Props = $props();

  const changedAt = useTimestamp(() => ({
    time: new Date(change.at),
    live: false,
    format: "compact",
  }));

  const label = $derived(promiseMachineLabel({ change, dueAt, now }));
  const Glyph = $derived(PROMISE_GLYPHS[promiseState]);
</script>

<div class="flex min-w-0 flex-col gap-1" data-promise-why={change.kind}>
  <div class="flex min-w-0 items-start justify-between gap-x-3">
    <p class="flex min-w-0 items-start gap-1.5 text-[13px] font-medium leading-5 text-foreground">
      <Glyph class="mt-[3px] size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span class="min-w-0 text-pretty">{label}</span>
    </p>

    <p class="mt-0.5 shrink-0 text-[11px] font-medium leading-4 tabular-nums text-muted-foreground">
      {changedAt.time}
    </p>
  </div>

  <p
    class="line-clamp-3 pl-5 text-[13px] leading-5 text-muted-foreground [overflow-wrap:anywhere]"
    data-promise-why-text=""
  >
    {text}
  </p>

  {#if change.kind === "removed"}
    <p class="pl-5 text-xs leading-4 text-muted-foreground" data-promise-why-reason="">
      {promiseRemovalReason(change.reason)}
    </p>
  {/if}
</div>
