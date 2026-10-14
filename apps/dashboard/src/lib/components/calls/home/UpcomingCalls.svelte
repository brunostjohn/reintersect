<script lang="ts">
  import type { UpcomingEntry } from "./types";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { withoutReadOnlyCopies } from "@reintersect/connect-svelte/connectIdentity";
  import { m } from "@reintersect/copy/messages";
  import { Collapsible, useInterval } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Duration } from "effect";
  import { goto } from "$app/navigation";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { withoutDetachedMirrors } from "$lib/components/calls/callMirror";
  import { callPath, dmCallHref } from "$lib/components/calls/callPaths";
  import { useZeroQuery } from "$lib/components/zero";
  import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";
  import UpcomingCallRow from "./UpcomingCallRow.svelte";
  import { orderUpcoming, pairPartnerId, upcomingWindow } from "./upcomingCalls";

  const NOW_TICK = Duration.seconds(15);

  const PHONE_LIMIT = 3;

  const auth = useAuthContext();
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
  const mirrorQuery = useZeroQuery(() =>
    flag.flagValue
      ? queries.calls.upcomingMirrorsForMember({ nowMs: range.nowMs, untilMs: range.untilMs })
      : undefined,
  );
  const connectedQuery = useZeroQuery(() => (flag.flagValue ? queries.connect.mine() : undefined));
  const connected = $derived(connectedQuery.current ?? []);
  const entries = $derived(
    orderUpcoming({
      calls: withoutReadOnlyCopies(query.current ?? [], connected),
      mirrors: withoutDetachedMirrors(mirrorQuery.current ?? [], connected),
      nowMs,
    }),
  );
  const leading = $derived(entries.slice(0, PHONE_LIMIT));
  const rest = $derived(entries.slice(PHONE_LIMIT));

  let expanded = $state(false);
  const moreLabel = $derived(
    expanded
      ? m.common_actions_show_fewer()
      : m.calls_recap_upcoming_see_more({ count: rest.length }),
  );

  const callHref = (entry: UpcomingEntry) =>
    entry.kind === "pair"
      ? dmCallHref({
          partnerMemberId: pairPartnerId(entry.call, auth.memberId),
          callId: entry.call.id,
        })
      : callPath({
          teamSlug: entry.call.team?.slug ?? "",
          postId: entry.call.postId,
          callId: entry.call.id,
        });

  const join = (entry: UpcomingEntry) => {
    void goto(callHref(entry), { state: { callEntry: { skipPreview: false, source: "home" } } });
  };
</script>

{#snippet rows(list: readonly UpcomingEntry[])}
  {#each list as entry (entry.call.id)}
    <UpcomingCallRow {entry} {nowMs} onJoin={() => join(entry)} />
  {/each}
{/snippet}

{#if entries.length > 0}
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
