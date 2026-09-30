<script lang="ts">
  import type { UpcomingCall } from "./types";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { Collapsible, useInterval } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Duration } from "effect";
  import { goto } from "$app/navigation";
  import { callPath } from "$lib/components/calls/callPaths";
  import { useZeroQuery } from "$lib/components/zero";
  import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";
  import UpcomingCallRow from "./UpcomingCallRow.svelte";
  import { orderUpcomingCalls, upcomingWindow } from "./upcomingCalls";

  const NOW_TICK = Duration.seconds(15);

  const PHONE_LIMIT = 3;

  const flag = useFeatureFlag(
    () => "calls",
    () => ({ inDevValue: true, fallbackValue: false }),
  );

  let nowMs = $state(Date.now());

  useInterval(() => ({
    time: NOW_TICK,
    autoStart: true,
    execute: () => {
      nowMs = Date.now();
    },
  }));

  const range = $derived(upcomingWindow(nowMs));
  const query = useZeroQuery(() =>
    flag.flagValue
      ? queries.calls.upcomingForMember({ nowMs: range.nowMs, untilMs: range.untilMs })
      : undefined,
  );
  const calls = $derived(orderUpcomingCalls(query.current ?? [], nowMs));
  const leading = $derived(calls.slice(0, PHONE_LIMIT));
  const rest = $derived(calls.slice(PHONE_LIMIT));

  let expanded = $state(false);
  const moreLabel = $derived(
    expanded
      ? m.common_actions_show_fewer()
      : m.calls_recap_upcoming_see_more({ count: rest.length }),
  );

  const join = (call: UpcomingCall) => {
    void goto(callPath({ teamSlug: call.team?.slug ?? "", postId: call.postId, callId: call.id }), {
      state: { callEntry: { skipPreview: false, source: "home" } },
    });
  };
</script>

{#snippet rows(list: readonly UpcomingCall[])}
  {#each list as call (call.id)}
    <UpcomingCallRow {call} {nowMs} onJoin={() => join(call)} />
  {/each}
{/snippet}

{#if calls.length > 0}
  <section class="@container/upcoming flex flex-col gap-2" aria-labelledby="upcoming-calls-heading">
    <h2
      id="upcoming-calls-heading"
      class="text-[11px] font-medium uppercase tracking-[0.09em] text-muted-foreground"
    >
      {m.calls_recap_upcoming_heading()}
    </h2>

    <Collapsible.Root
      bind:open={expanded}
      class="overflow-hidden rounded-xl border border-muted-foreground/20 bg-card"
    >
      <ul class="divide-y divide-border/70">
        {@render rows(leading)}
      </ul>

      {#if rest.length > 0}
        <Collapsible.Content
          forceMount
          class="grid grid-rows-[0fr] transition-[grid-template-rows,visibility] duration-200 ease-out data-[state=open]:grid-rows-[1fr] data-[state=closed]:invisible motion-reduce:transition-none @lg/upcoming:grid-rows-[1fr] @lg/upcoming:data-[state=closed]:visible"
        >
          <div class="min-h-0 overflow-hidden">
            <ul class="divide-y divide-border/70 border-t border-border/70">
              {@render rows(rest)}
            </ul>
          </div>
        </Collapsible.Content>

        <Collapsible.Trigger
          class="group/more flex min-h-10 w-full items-center gap-1 rounded-b-[11px] border-t border-border/70 px-3 text-left text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @lg/upcoming:hidden"
        >
          {moreLabel}
          <ChevronDown
            class="size-3.5 shrink-0 transition-transform group-data-[state=open]/more:rotate-180 motion-reduce:transition-none"
            aria-hidden="true"
          />
        </Collapsible.Trigger>
      {/if}
    </Collapsible.Root>
  </section>
{/if}
