export interface RenewPreviewLeaseOptions {
  readonly sandboxId: string;
  readonly sandboxName: string;
  readonly runtimeSessionId: string;
  readonly idleUntil: Date;
  readonly maxUntil: Date;
}
