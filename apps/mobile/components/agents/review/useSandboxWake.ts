import type { ReviewSession, ReviewSnapshot } from "@/lib/agents/review/reviewSession";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { useEffect, useRef, useState } from "react";
import { STORED_AGE_TICK_MS, storedSince } from "@/lib/agents/review/reviewStoredAge";
import { showToast } from "@/lib/toast";

interface SandboxWakeOptions {
  readonly conversationId: string;
  readonly session: ReviewSession;
  readonly snapshot: ReviewSnapshot;
}

const wakeFailed = () => showToast({ kind: "error", title: m.agents_review_sandbox_wake_failed() });

export const useSandboxWake = ({ conversationId, session, snapshot }: SandboxWakeOptions) => {
  const [sandbox] = useQuery(queries.ai.codingSandbox({ conversationId }));
  const [waking, setWaking] = useState(false);
  const previousState = useRef(sandbox?.state);
  const storedAt = snapshot.data?.storedAt;
  const state = sandbox?.state;
  const wakeFailedAt = sandbox?.wakeFailedAt;

  useEffect(() => {
    const woke = state === "Running" && previousState.current !== "Running";

    previousState.current = state;
    if (woke) setWaking(false);
    if (storedAt !== undefined && (state === "Running" || state === "Expired")) {
      session.refresh();
      return;
    }
    if (woke && session.getSnapshot().status === "unavailable") session.refresh();
  }, [state, storedAt, session]);

  const seenFailure = useRef(wakeFailedAt);

  useEffect(() => {
    if (wakeFailedAt === seenFailure.current) return;

    seenFailure.current = wakeFailedAt;
    if (wakeFailedAt === null || wakeFailedAt === undefined || !waking) return;

    setWaking(false);
    wakeFailed();
  }, [wakeFailedAt, waking]);

  const wake = () => {
    setWaking(true);
    void session.wake().catch((error: unknown) => {
      captureException(error);
      setWaking(false);
      wakeFailed();
    });
  };

  return { sandboxState: state, waking, wake };
};

export const useStoredSince = (storedAt: number | undefined) => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (storedAt === undefined) return undefined;

    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), STORED_AGE_TICK_MS);

    return () => clearInterval(timer);
  }, [storedAt]);

  return storedAt === undefined ? undefined : storedSince(storedAt, now);
};
