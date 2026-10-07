export type { ViewerStartFailure } from "@reintersect/connect-svelte/start";

export type ConversionMethod = "google" | "email" | "existing";

export interface ConversionInvite {
  readonly hostWorkspaceName: string;
  readonly circleName: string;
}
