import type { HarnessV1 } from "@ai-sdk/harness";
import type { ConversationType } from "@reintersect/database";
import type { Duration, Effect, Option, Redacted } from "effect";
import type { ReasoningEffort } from "#schema/modelDetails";

export type HarnessKind = Exclude<ConversationType, "reintersect">;

export interface BuildHarnessOptions {
  readonly kind: HarnessKind;
  readonly accessToken: Redacted.Redacted<string>;
  readonly accountId: Option.Option<string>;
  readonly port: number;
  readonly reasoningEffort?: ReasoningEffort;
  readonly startupTimeout: Duration.Duration;
}

export interface BuiltHarness {
  readonly harness: HarnessV1;
  readonly headers: Readonly<Record<string, string>>;
}

export interface HarnessAdaptersService {
  readonly build: (options: BuildHarnessOptions) => Effect.Effect<BuiltHarness>;
}
