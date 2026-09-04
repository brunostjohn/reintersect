import type { AgentErrorData } from "@reintersect/background-jobs/ai";

interface LostConnectionErrorOptions {
  hasExhaustedReconnects: boolean;
  agentNoun: string;
}

interface TransportErrorOptions {
  devSimulatedError: AgentErrorData | null;
  sendRejection: AgentErrorData | undefined;
  lostConnectionError: AgentErrorData | undefined;
  chatError: Error | undefined;
  agentNoun: string;
}

interface VisibleChatErrorOptions {
  chatError: Error | undefined;
  ongoingStreamId: string | null;
  hasExhaustedReconnects: boolean;
}

export const resolveVisibleChatError = ({
  chatError,
  ongoingStreamId,
  hasExhaustedReconnects,
}: VisibleChatErrorOptions) =>
  ongoingStreamId !== null && !hasExhaustedReconnects ? undefined : chatError;

export const resolveLostConnectionError = ({
  hasExhaustedReconnects,
  agentNoun,
}: LostConnectionErrorOptions): AgentErrorData | undefined =>
  hasExhaustedReconnects
    ? {
        kind: "internal",
        phase: "failed",
        provider: null,
        title: `Lost connection to the ${agentNoun}`,
        detail: "The response may still be running on our side. Try again to pick it back up.",
        retryable: true,
      }
    : undefined;

export const resolveTransportError = ({
  devSimulatedError,
  sendRejection,
  lostConnectionError,
  chatError,
  agentNoun,
}: TransportErrorOptions): AgentErrorData | undefined =>
  devSimulatedError ??
  sendRejection ??
  lostConnectionError ??
  (chatError
    ? {
        kind: "internal",
        phase: "failed",
        provider: null,
        title: `Reintersect couldn't reach the ${agentNoun}`,
        detail: "The request never made it through. Nothing was charged against your plan.",
        retryable: true,
      }
    : undefined);
