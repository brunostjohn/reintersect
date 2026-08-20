import type { ConnectionStatus } from "@reintersect/backend/schema";
import { Match } from "effect";

export type ConnectionTone = "connected" | "pending" | "attention" | "muted";

export interface ConnectionStatusDisplay {
  readonly label: string;
  readonly tone: ConnectionTone;
}

export const connectionStatusDisplay = (status: ConnectionStatus): ConnectionStatusDisplay =>
  Match.value(status).pipe(
    Match.when("ACTIVE", () => ({ label: "Connected", tone: "connected" }) as const),
    Match.when("INITIALIZING", () => ({ label: "Connecting", tone: "pending" }) as const),
    Match.when("INITIATED", () => ({ label: "Waiting for approval", tone: "pending" }) as const),
    Match.when("FAILED", () => ({ label: "Connection failed", tone: "attention" }) as const),
    Match.when("EXPIRED", () => ({ label: "Expired", tone: "attention" }) as const),
    Match.when("REVOKED", () => ({ label: "Revoked", tone: "attention" }) as const),
    Match.when("INACTIVE", () => ({ label: "Disabled", tone: "muted" }) as const),
    Match.exhaustive,
  );

export const CONNECTION_TONE_CLASS: Record<ConnectionTone, string> = {
  connected: "text-muted-foreground",
  pending:
    "rounded-full bg-blue-500/10 px-1.5 py-0.5 text-[11px] font-medium leading-4 text-blue-700 dark:bg-blue-400/15 dark:text-blue-300",
  attention:
    "rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-medium leading-4 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300",
  muted:
    "rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium leading-4 text-muted-foreground",
};

export const isSettledStatus = (status: ConnectionStatus) =>
  status !== "INITIALIZING" && status !== "INITIATED";

export const isPendingStatus = (status: ConnectionStatus) => !isSettledStatus(status);

export const needsReconnect = (status: ConnectionStatus) =>
  status === "EXPIRED" || status === "FAILED" || status === "REVOKED";
