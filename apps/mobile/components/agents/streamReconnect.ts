import { Array, Option, pipe } from "effect";

export const RECONNECT_SETTLE_DELAY_MS = 1500;
export const RECONNECT_BASE_DELAY_MS = 1000;
export const RECONNECT_MAX_DELAY_MS = 15_000;
export const RECONNECT_MAX_ATTEMPTS = 8;

export type StreamChatStatus = "submitted" | "streaming" | "ready" | "error";

export interface ReconnectRecord {
  readonly streamId: string;
  readonly attempts: number;
}

export const NO_RECONNECTS: ReconnectRecord = { streamId: "", attempts: 0 };

interface ReconnectDelayOptions {
  readonly attempts: number;
  readonly hasAttachedToStream: boolean;
  readonly random: () => number;
}

export const reconnectDelayMs = ({
  attempts,
  hasAttachedToStream,
  random,
}: ReconnectDelayOptions) => {
  if (!hasAttachedToStream) return 0;

  const ceiling = Math.min(RECONNECT_MAX_DELAY_MS, RECONNECT_BASE_DELAY_MS * 2 ** attempts);

  return RECONNECT_SETTLE_DELAY_MS + Math.floor(random() * ceiling);
};

export const attemptsFor = (record: ReconnectRecord, streamId: string | null) =>
  streamId !== null && record.streamId === streamId ? record.attempts : 0;

export const isChatIdle = (status: StreamChatStatus) => status === "ready" || status === "error";

interface AttachableOptions {
  readonly streamId: string | null;
  readonly status: StreamChatStatus;
  readonly attaching: boolean;
  readonly suspended: boolean;
}

export const canAttach = ({ streamId, status, attaching, suspended }: AttachableOptions) =>
  streamId !== null && !attaching && !suspended && isChatIdle(status);

interface ReconnectDueOptions extends AttachableOptions {
  readonly attempts: number;
}

export const reconnectDue = (options: ReconnectDueOptions) =>
  canAttach(options) && options.attempts < RECONNECT_MAX_ATTEMPTS;

interface ExhaustedOptions {
  readonly streamId: string | null;
  readonly status: StreamChatStatus;
  readonly attempts: number;
}

export const reconnectsExhausted = ({ streamId, status, attempts }: ExhaustedOptions) =>
  streamId !== null && isChatIdle(status) && attempts >= RECONNECT_MAX_ATTEMPTS;

export interface ResumeTarget {
  readonly messageId: string;
  readonly persistedSteps: number;
}

interface ResumeEvent {
  readonly assistantMessage?: { readonly id: string; readonly persistedSteps: number } | null;
}

export const resumeTargetOf = (events: readonly ResumeEvent[]) =>
  pipe(
    Array.findLast(events, ({ assistantMessage }) => assistantMessage != null),
    Option.flatMapNullable(({ assistantMessage }) => assistantMessage),
    Option.map(({ id, persistedSteps }): ResumeTarget => ({ messageId: id, persistedSteps })),
    Option.getOrUndefined,
  );

const queryParam = ([key, value]: readonly [string, string]) =>
  `${key}=${encodeURIComponent(value)}`;

export const resumeQuery = (target: ResumeTarget | undefined) => {
  const tail: ReadonlyArray<readonly [string, string]> =
    target === undefined
      ? []
      : [
          ["message", target.messageId],
          ["step", String(target.persistedSteps)],
        ];

  return `?${[["wait", "1"] as const, ...tail].map(queryParam).join("&")}`;
};
