import type { ExecuteSource } from "$lib/analytics/types";

export type EchoActionVariant = "pill" | "inline";

export interface EchoActionClasses {
  readonly button: string;
  readonly retry: string;
  readonly inert: string;
  readonly status: string;
  readonly link: string;
  readonly icon: string;
  readonly label: string;
}

export interface CallDoItTarget {
  readonly id: string;
  readonly task: string;
  readonly atMs: number | null;
  readonly source: Extract<ExecuteSource, "call_request" | "call_item">;
}
