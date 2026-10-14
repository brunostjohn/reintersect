<script lang="ts">
  import type { DmCallPartner } from "$lib/components/calls/dm/types";
  import type { IncomingCallPhase } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { DM_CALL_RING_MS } from "@reintersect/effect/schema";
  import { IsTabletOrBelow } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { watch } from "runed";
  import { prefersReducedMotion } from "svelte/motion";
  import { SvelteSet } from "svelte/reactivity";
  import { fly } from "svelte/transition";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { dmCallHref } from "$lib/components/calls/callPaths";
  import { useDmCallStart } from "$lib/components/calls/dm/dmCallStart.svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
  import { useStartupIdle } from "$lib/hooks/useStartupIdle.svelte";
  import { usePresence } from "$lib/presence";
  import IncomingCallSheet from "./IncomingCallSheet.svelte";
  import { startRingTone } from "./ringTone";

  interface LatchedRing {
    readonly callId: string;
    readonly createdAt: number;
    readonly caller: DmCallPartner;
  }

  const MISSED_SHOWN_MS = 8000;

  const TICK_MS = 1000;

  const flag = useCircleChatFlag();
  const startupIdle = useStartupIdle();
  const presence = usePresence();
  const phoneLayout = new IsTabletOrBelow();
  const dmStart = useDmCallStart();
  const decline = useZeroMutation(() => ({
    mutator: mutators.calls.declineDm,
    errorMessage: m.calls_dm_decline_failed(),
  }));
  const settled = new SvelteSet<string>();

  let nowMs = $state(Date.now());
  let latched = $state.raw<LatchedRing | null>(null);
  let joiningId = $state<string | null>(null);

  const ringingQuery = useZeroQuery(() =>
    flag.flagValue && startupIdle.current ? queries.calls.ringingForMe({}) : undefined,
  );
  const fresh = $derived(
    (ringingQuery.current ?? []).find(
      (row) => !settled.has(row.id) && row.createdAt > nowMs - DM_CALL_RING_MS,
    ),
  );
  const latchedQuery = useZeroQuery(() =>
    latched === null ? undefined : queries.calls.byId({ callId: latched.callId }),
  );

  watch(
    () => fresh,
    (row) => {
      if (row === undefined || row.id === latched?.callId) return;
      if (presence?.silencesAlert(true)) return;

      nowMs = Date.now();

      if (row.createdAt <= nowMs - DM_CALL_RING_MS) return;

      latched = {
        callId: row.id,
        createdAt: row.createdAt,
        caller: {
          memberId: row.createdById,
          name: userDisplayName(row.createdBy?.user),
          user: row.createdBy?.user ?? null,
        },
      };
    },
  );

  const phase = $derived.by((): IncomingCallPhase | null => {
    if (latched === null || settled.has(latched.callId)) return null;
    if (page.url.pathname.includes(`/call/${latched.callId}`)) return null;
    if (joiningId === latched.callId) return "joining";

    const call = latchedQuery.current;
    const ringEndsAt = latched.createdAt + DM_CALL_RING_MS;
    const missedState = nowMs < ringEndsAt + MISSED_SHOWN_MS ? "missed" : null;

    if (call === undefined) return nowMs < ringEndsAt ? "ringing" : null;
    if (call.ringOutcome === "missed") return missedState;
    if (call.ringOutcome !== null) return null;
    if (call.status === "ended" || call.status === "cancelled") return missedState;

    return nowMs < ringEndsAt ? "ringing" : missedState;
  });

  $effect(() => {
    if (phase === null) return;

    const timer = setInterval(() => (nowMs = Date.now()), TICK_MS);

    return () => clearInterval(timer);
  });

  $effect(() => {
    if (phase !== "ringing") return;

    return startRingTone();
  });

  const settle = (callId: string) => {
    settled.add(callId);
  };

  const join = (ring: LatchedRing) => {
    joiningId = ring.callId;
    void goto(dmCallHref({ partnerMemberId: ring.caller.memberId, callId: ring.callId }), {
      state: { callEntry: { skipPreview: true, source: "dm_ring" } },
    });
  };

  const declineRing = (ring: LatchedRing) => {
    settle(ring.callId);
    void decline.mutate({ callId: ring.callId });
  };

  const callBack = (ring: LatchedRing) => {
    settle(ring.callId);
    void dmStart.start({
      partnerMemberId: ring.caller.memberId,
      openCallId: undefined,
      source: "dm_ring",
    });
  };
</script>

{#if latched && phase}
  {@const ring = latched}
  <div
    class={phoneLayout.current
      ? "fixed inset-x-3 top-[calc(env(safe-area-inset-top)+0.5rem)] z-[60]"
      : "fixed left-1/2 top-3 z-[60] w-[min(calc(100vw-2rem),25rem)] -translate-x-1/2"}
    transition:fly={{ y: -12, duration: prefersReducedMotion.current ? 0 : 200 }}
  >
    <IncomingCallSheet
      caller={ring.caller}
      {phase}
      layout={phoneLayout.current ? "phone" : "desktop"}
      onJoin={() => join(ring)}
      onDecline={() => declineRing(ring)}
      onCallBack={() => callBack(ring)}
      onDismiss={() => settle(ring.callId)}
    />
  </div>
{/if}

<p class="sr-only" role="status" aria-live="assertive">
  {#if latched && phase === "ringing"}
    {m.calls_dm_ring_announce({ name: latched.caller.name })}
  {/if}
</p>
