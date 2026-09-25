import {
  type AgentErrorData,
  type AgentUIMessage,
  isAgentErrorPart,
} from "@reintersect/background-jobs/ai";
import { m } from "@reintersect/copy/messages";

export type TransportErrorReason =
  | "simulated"
  | "send_rejected"
  | "lost_connection"
  | "network"
  | "server";

export interface TransportError {
  data: AgentErrorData;
  reason: TransportErrorReason;
}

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
  errorFollowsLandedReply: boolean;
}

interface LandedReplyOptions {
  trailing: AgentUIMessage | undefined;
  uiMessages: readonly AgentUIMessage[];
}

// i18n-ignore: matches the AI SDK's generic stream error message, never rendered
const GENERIC_STREAM_ERROR_TEXT = "An error occurred.";

const isSettledReply = (message: AgentUIMessage) =>
  message.metadata?.timing?.finishedAt !== undefined ||
  message.parts.some((part) => isAgentErrorPart(part) && part.data.phase === "failed");

export const hasLandedReply = ({ trailing, uiMessages }: LandedReplyOptions) => {
  if (trailing?.role !== "assistant") return false;
  if (isSettledReply(trailing)) return true;

  const persisted = uiMessages.find(({ id }) => id === trailing.id);

  return persisted !== undefined && isSettledReply(persisted);
};

export const isNetworkError = (error: Error) =>
  error instanceof TypeError && /fetch|network|load failed/i.test(error.message);

export const readableErrorDetail = (error: Error) => {
  const text = error.message.trim();

  if (isNetworkError(error) || text === "" || text === GENERIC_STREAM_ERROR_TEXT) return undefined;
  if (/^[{[<]/.test(text)) return undefined;

  return text;
};

export const resolveVisibleChatError = ({
  chatError,
  ongoingStreamId,
  hasExhaustedReconnects,
  errorFollowsLandedReply,
}: VisibleChatErrorOptions) => {
  if (errorFollowsLandedReply) return undefined;
  if (ongoingStreamId !== null && !hasExhaustedReconnects) return undefined;

  return chatError;
};

export const resolveLostConnectionError = ({
  hasExhaustedReconnects,
  agentNoun,
}: LostConnectionErrorOptions): AgentErrorData | undefined =>
  hasExhaustedReconnects
    ? {
        kind: "internal",
        phase: "failed",
        provider: null,
        title: m.errors_agent_lost_connection_title({ noun: agentNoun }),
        detail: m.errors_agent_lost_connection_detail(),
        retryable: true,
      }
    : undefined;

const chatErrorCard = (chatError: Error, agentNoun: string): TransportError => {
  if (isNetworkError(chatError)) {
    return {
      reason: "network",
      data: {
        kind: "internal",
        phase: "failed",
        provider: null,
        title: m.errors_agent_network_title({ noun: agentNoun }),
        detail: m.errors_agent_network_detail(),
        retryable: true,
      },
    };
  }

  return {
    reason: "server",
    data: {
      kind: "internal",
      phase: "failed",
      provider: null,
      title: m.errors_agent_server_title({ noun: agentNoun }),
      detail: readableErrorDetail(chatError) ?? m.errors_agent_server_detail(),
      retryable: true,
    },
  };
};

export const resolveTransportError = ({
  devSimulatedError,
  sendRejection,
  lostConnectionError,
  chatError,
  agentNoun,
}: TransportErrorOptions): TransportError | undefined => {
  if (devSimulatedError !== null) return { data: devSimulatedError, reason: "simulated" };
  if (sendRejection !== undefined) return { data: sendRejection, reason: "send_rejected" };
  if (lostConnectionError !== undefined) {
    return { data: lostConnectionError, reason: "lost_connection" };
  }
  if (chatError === undefined) return undefined;

  return chatErrorCard(chatError, agentNoun);
};
