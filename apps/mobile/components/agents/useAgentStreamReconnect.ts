import type { StreamChatStatus } from "@/components/agents/streamReconnect";
import { captureException } from "@sentry/react-native";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import {
  attemptsFor,
  canAttach,
  NO_RECONNECTS,
  reconnectDelayMs,
  reconnectDue,
  reconnectsExhausted,
} from "@/components/agents/streamReconnect";

interface AgentStreamReconnectOptions {
  readonly streamId: string | null | undefined;
  readonly status: StreamChatStatus;
  readonly suspended: boolean;
  readonly attach: () => Promise<void>;
}

export const useAgentStreamReconnect = ({
  streamId: rawStreamId,
  status,
  suspended,
  attach,
}: AgentStreamReconnectOptions) => {
  const streamId = rawStreamId ?? null;
  const [attaching, setAttaching] = useState(false);
  const [record, setRecord] = useState(NO_RECONNECTS);
  const attachedStreamId = useRef<string | null>(null);
  const attempts = attemptsFor(record, streamId);
  const attachable = canAttach({ streamId, status, attaching, suspended });
  const due = reconnectDue({ streamId, status, attaching, suspended, attempts });

  const run = (target: string, nextAttempts: number) => {
    attachedStreamId.current = target;
    setRecord({ streamId: target, attempts: nextAttempts });
    setAttaching(true);
    void attach()
      .catch(captureException)
      .finally(() => setAttaching(false));
  };
  const latest = useRef({ attachable, streamId, run });
  latest.current = { attachable, streamId, run };

  useEffect(() => {
    if (!due || streamId === null) return;

    const delay = reconnectDelayMs({
      attempts,
      hasAttachedToStream: attachedStreamId.current === streamId,
      random: Math.random,
    });
    const timer = setTimeout(() => latest.current.run(streamId, attempts + 1), delay);

    return () => clearTimeout(timer);
  }, [due, streamId, attempts]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      const { attachable: canWake, streamId: current, run: wake } = latest.current;

      if (next !== "active" || !canWake || current === null) return;
      wake(current, 1);
    });

    return () => subscription.remove();
  }, []);

  return {
    exhausted: reconnectsExhausted({ streamId, status, attempts }),
    retry: () => {
      if (streamId === null || attaching) return;
      run(streamId, 1);
    },
  };
};
