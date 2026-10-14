import type { Effect } from "effect";
import type { GenerationObservability } from "#ai/generationObservability";
import type { ProviderRoute, RouteCallContext } from "./types.ts";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { withAiTrace } from "@reintersect/effect/services";
import { withAiPrivacyWhen } from "#ai/discordPrivacy";

export type StructuringCall = "initial" | "repair";

export interface StructuringObservabilityOptions {
  readonly context: RouteCallContext;
  readonly route: ProviderRoute;
  readonly promptName: string;
  readonly promptVersion: string;
  readonly call: StructuringCall;
}

export const structuringProperties = (context: RouteCallContext) => ({
  feature: "circle_chat_structuring",
  organization_id: context.organizationId,
  team_id: context.teamId,
  structuring_task: context.task,
  structuring_role: context.role,
  structuring_pass: context.pass,
  contract_version: STRUCTURING_CONTRACT_VERSION,
});

export const structuringObservability = ({
  context,
  route,
  promptName,
  promptVersion,
  call,
}: StructuringObservabilityOptions): GenerationObservability => ({
  spanName: `circle_chat_${context.task}_${call}`,
  prompt: { name: promptName, version: promptVersion },
  properties: {
    ...structuringProperties(context),
    structuring_call: call,
    structuring_provider: route.provider,
    structuring_tier: route.tier ?? "standard",
    reasoning_effort: route.reasoning,
  },
});

export interface StructuringTraceOptions {
  readonly context: RouteCallContext;
  readonly requestKey: string;
  readonly privacy: boolean;
}

export const withStructuringTrace =
  ({ context, requestKey, privacy }: StructuringTraceOptions) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      withAiTrace({
        name: `circle_chat_${context.task}`,
        sessionId: requestKey,
        groups: { organization: context.organizationId, team: context.teamId },
        properties: structuringProperties(context),
      }),
      withAiPrivacyWhen(privacy),
    );
