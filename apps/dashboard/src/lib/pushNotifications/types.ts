export type PushOperation = "idle" | "enabling" | "disabling" | "reconciling";
export type FailedPushOperation = Exclude<PushOperation, "idle">;

export interface PushSubscriptionSnapshot {
  endpoint: string;
  expirationTime: number | null | undefined;
}
