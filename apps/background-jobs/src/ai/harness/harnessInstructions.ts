import type { AgentConversationPurpose } from "@reintersect/effect/schema";
import type { PromptsAndArgs } from "@reintersect/effect/types";
import type { AgentPromptVariableContext } from "#ai/preparePrompts";
import { dev } from "@reintersect/effect";
import { getAgentConversationPermalink } from "@reintersect/effect/schema";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { appUrl, SYSTEM_METADATA_OPEN_TAG } from "@reintersect/effect/utils";
import { Effect, Match } from "effect";
import { CAPABILITY_SECTION } from "#ai/prompts/capabilitySection";
import {
  CUSTOM_EMOJI_NOTATION_SECTION,
  DEV_HARNESS_EXECUTE_PROMPT,
  DEV_HARNESS_PROMPT,
  EXTERNAL_REFERENCES_SECTION,
  promptContextValue,
} from "#ai/prompts/index";

const harnessPromptSelection = (purpose: AgentConversationPurpose) =>
  Match.value(purpose).pipe(
    Match.when("chat", () => ({
      name: "reintersect-harness" as const,
      devPrompt: DEV_HARNESS_PROMPT,
    })),
    Match.when("execute", () => ({
      name: "reintersect-harness-execute" as const,
      devPrompt: DEV_HARNESS_EXECUTE_PROMPT,
    })),
    Match.exhaustive,
  );

export interface HarnessPromptVariableContext {
  readonly conversationId: string;
  readonly user: AgentPromptVariableContext["user"];
  readonly workspace: AgentPromptVariableContext["workspace"];
}

const makeHarnessPromptVariables = ({
  conversationId,
  user,
  workspace,
}: HarnessPromptVariableContext) =>
  ({
    agentSessionUrl: getAgentConversationPermalink({ origin: appUrl, conversationId }),
    userFirstName: promptContextValue(user.firstName ?? ""),
    userLastName: promptContextValue(user.lastName ?? ""),
    userEmail: promptContextValue(user.email),
    workspaceName: promptContextValue(workspace.name),
  }) satisfies PromptsAndArgs["reintersect-harness"];

export interface BuildHarnessInstructionsOptions extends HarnessPromptVariableContext {
  readonly purpose: AgentConversationPurpose;
}

export const buildHarnessInstructions = Effect.fn("ai.harness.buildInstructions")(function* ({
  purpose,
  ...context
}: BuildHarnessInstructionsOptions) {
  const posthog = yield* PosthogService;

  const prompt = harnessPromptSelection(purpose);
  const variables = makeHarnessPromptVariables(context);

  const compiledPrompt = yield* Effect.if(dev, {
    onTrue: () =>
      Effect.succeed(
        prompt.devPrompt({
          agentSessionUrl: variables.agentSessionUrl,
          userFirstName: context.user.firstName ?? "",
          workspaceName: context.workspace.name,
        }),
      ),
    onFalse: () =>
      posthog.prompts
        .get(prompt.name, variables)
        .pipe(Effect.map((published) => published.compiledPrompt)),
  });

  yield* Effect.logError("Harness prompt is missing the system metadata tag").pipe(
    Effect.unless(() => compiledPrompt.includes(SYSTEM_METADATA_OPEN_TAG)),
  );

  return `${compiledPrompt}\n\n${EXTERNAL_REFERENCES_SECTION}\n\n${CUSTOM_EMOJI_NOTATION_SECTION}\n\n${CAPABILITY_SECTION}`;
});
