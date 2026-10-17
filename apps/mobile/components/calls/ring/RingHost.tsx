import type { IncomingCallPhase, LatchedRing } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, AppState } from "react-native";
import { dmCallPartner } from "@/components/calls/dm/dmCallPartner";
import { dmCallHref } from "@/components/calls/dm/dmCallRoutes";
import { isWithinRingWindow } from "@/components/calls/dm/dmCallState";
import { useDmCallStart } from "@/components/calls/dm/useDmCallStart";
import { useDmCallsEnabled } from "@/components/calls/dm/useDmCallsEnabled";
import { haptics } from "@/lib/haptics";
import { observeMutation } from "@/lib/optimisticMutation";
import { usePresenceReader } from "@/lib/presence/context";
import { useRouteSelector } from "@/lib/routeSnapshot";
import { showToast } from "@/lib/toast";
import { IncomingCallSheet } from "./IncomingCallSheet";
import { RingTone } from "./RingTone";
import { freshRing, isLiveCallPath, isRingTracked, ringPhase } from "./ringPhase";

const TICK_MS = 1000;

const NOTHING_SETTLED: ReadonlySet<string> = new Set();

const UNROUTED = "";

interface ShownRing {
  readonly ring: LatchedRing;
  readonly phase: IncomingCallPhase;
}

const ActiveRingHost = () => {
  const zero = useZero();
  const router = useRouter();
  const presence = usePresenceReader();
  const dmStart = useDmCallStart();
  const [nowMs, setNowMs] = useState(Date.now);
  const [latched, setLatched] = useState<LatchedRing | null>(null);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [settled, setSettled] = useState(NOTHING_SETTLED);
  const [shown, setShown] = useState<ShownRing | null>(null);
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const afterClosed = useRef<(() => void) | null>(null);
  const [rows] = useQuery(queries.calls.ringingForMe({}));
  const [call] = useQuery(latched !== null && queries.calls.byId({ callId: latched.callId }));
  const fresh = freshRing({ rows, settled, nowMs });
  const tracked = isRingTracked({ latched, settled, nowMs });
  const joining = latched !== null && joiningId === latched.callId && !settled.has(latched.callId);
  const pathname = useRouteSelector((route) => (tracked || joining ? route.pathname : UNROUTED));
  const phase = ringPhase({ latched, call, settled, joiningId, pathname, nowMs });
  const audible = phase === "ringing" && foreground && !isLiveCallPath(pathname);

  if (latched !== null && phase !== null && (shown?.ring !== latched || shown.phase !== phase)) {
    setShown({ ring: latched, phase });
  }

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      setForeground(state === "active");
      setNowMs(Date.now());
    });

    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (fresh === undefined || fresh.id === latched?.callId) return;
    if (presence.silencesAlert(true)) return;

    const now = Date.now();

    if (!isWithinRingWindow(fresh.createdAt, now)) return;

    setNowMs(now);
    setLatched({
      callId: fresh.id,
      createdAt: fresh.createdAt,
      caller: dmCallPartner(fresh.createdById, fresh.createdBy?.user),
    });
  }, [fresh, latched, presence]);

  useEffect(() => {
    if (!tracked) return;

    const timer = setInterval(() => setNowMs(Date.now()), TICK_MS);

    return () => clearInterval(timer);
  }, [tracked]);

  useEffect(() => {
    if (phase !== "ringing" || latched === null) return;

    AccessibilityInfo.announceForAccessibility(
      m.calls_dm_ring_announce({ name: latched.caller.name }),
    );
  }, [phase, latched]);

  const settle = (callId: string) => setSettled((current) => new Set([...current, callId]));

  const join = ({ callId, caller }: LatchedRing) => {
    haptics.press();
    afterClosed.current = () => {
      settle(callId);
      router.push(
        dmCallHref(
          { partnerMemberId: caller.memberId, callId },
          { skipPreview: true, source: "dm_ring" },
        ),
      );
    };
    setJoiningId(callId);
  };

  const decline = ({ callId }: LatchedRing) => {
    haptics.tap();
    settle(callId);
    void observeMutation(() => zero.mutate(mutators.calls.declineDm({ callId }))).confirmed.then(
      (declined) => {
        if (!declined) showToast({ kind: "error", title: m.calls_dm_decline_failed() });
      },
    );
  };

  const callBack = ({ callId, caller }: LatchedRing) => {
    afterClosed.current = () =>
      void dmStart.start({
        partnerMemberId: caller.memberId,
        openCallId: undefined,
        source: "dm_ring",
      });
    settle(callId);
  };

  const closed = () => {
    const next = afterClosed.current;

    afterClosed.current = null;
    next?.();
  };

  return (
    <>
      {audible ? <RingTone /> : null}
      {shown === null ? null : (
        <IncomingCallSheet
          key={shown.ring.callId}
          open={phase === "ringing" || phase === "missed"}
          caller={shown.ring.caller}
          phase={shown.phase}
          onJoin={() => join(shown.ring)}
          onDecline={() => decline(shown.ring)}
          onCallBack={() => callBack(shown.ring)}
          onDismiss={() => settle(shown.ring.callId)}
          onClosed={closed}
        />
      )}
    </>
  );
};

export const RingHost = () => (useDmCallsEnabled() ? <ActiveRingHost /> : null);
