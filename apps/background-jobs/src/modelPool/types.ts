import type { ModelProvider } from "@reintersect/database";

export interface PoolLapse {
  readonly authId: string;
  readonly lapsedOn: string;
}

export interface PoolLapseNotice extends PoolLapse {
  readonly organizationId: string;
}

export interface WorkspaceAccountLapse {
  readonly kind: "workspace";
  readonly provider: ModelProvider;
}

export interface SharedAccountLapse {
  readonly kind: "shared";
  readonly provider: ModelProvider;
  readonly sharerId: string;
  readonly workspaceName: string;
}

export type PoolAccountLapse = WorkspaceAccountLapse | SharedAccountLapse;

export interface SweepPoolOptions {
  readonly organizationId: string;
  readonly since: Date;
}
