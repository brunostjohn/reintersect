export type SandboxLeaseKind = "preview" | "terminal";

export interface RenewSandboxLeaseOptions {
  readonly kind: SandboxLeaseKind;
  readonly sandboxId: string;
  readonly sandboxName: string;
  readonly runtimeSessionId: string;
  readonly idleUntil: Date | null;
  readonly maxUntil: Date;
}
