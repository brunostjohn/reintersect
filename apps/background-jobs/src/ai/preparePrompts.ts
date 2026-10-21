import type { AgentConversationPurpose } from "@reintersect/effect/schema";
import type { AiPromptRef } from "@reintersect/effect/services";
import type { PromptsAndArgs, ReintersectAgentPromptArgs } from "@reintersect/effect/types";
import { PrismaService } from "@reintersect/database";
import { dev } from "@reintersect/effect";
import { GenericError } from "@reintersect/effect/errors";
import { getAgentConversationPermalink } from "@reintersect/effect/schema";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { appUrl, SYSTEM_METADATA_OPEN_TAG } from "@reintersect/effect/utils";
import { Array, Effect, Match, Option } from "effect";
import { CAPABILITY_SECTION } from "#ai/prompts/capabilitySection";
import { ATTACHMENT_MARKER_SENTENCE } from "#ai/prompts/sections";
import { CODING_AGENT_PROMPT } from "./codingPrompt";
import { AGENT_RICH_RESPONSES_PROMPT } from "./markdown";
import {
  CUSTOM_EMOJI_NOTATION_SECTION,
  DEV_EXECUTE_PROMPT,
  DEV_PROMPT,
  EXTERNAL_REFERENCES_SECTION,
  promptContextValue,
} from "./prompts";

const DEV_PROMPT_REF: AiPromptRef = { name: "dev-prompt" };

const MEMORY_METADATA_SENTENCE = "One key you will see is memory";

const promptSelection = (purpose: AgentConversationPurpose) =>
  Match.value(purpose).pipe(
    Match.when("chat", () => ({ name: "reintersect-agent" as const, devPrompt: DEV_PROMPT })),
    Match.when("execute", () => ({
      name: "reintersect-agent-execute" as const,
      devPrompt: DEV_EXECUTE_PROMPT,
    })),
    Match.exhaustive,
  );

export interface AgentPromptVariableContext {
  readonly circles: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  readonly conversationId: string;
  readonly user: {
    readonly email: string;
    readonly firstName: string | null;
    readonly id: string;
    readonly lastName: string | null;
  };
  readonly workspace: { readonly id: string; readonly name: string };
}

export const makeAgentPromptVariables = ({
  circles,
  conversationId,
  user,
  workspace,
}: AgentPromptVariableContext) =>
  ({
    agentSessionUrl: getAgentConversationPermalink({ origin: appUrl, conversationId }),
    userId: user.id,
    userFirstName: promptContextValue(user.firstName ?? ""),
    userLastName: promptContextValue(user.lastName ?? ""),
    userEmail: promptContextValue(user.email),
    workspaceId: workspace.id,
    workspaceName: promptContextValue(workspace.name),
    circlesAndIds: Array.map(
      circles,
      ({ id, name }) => `${promptContextValue(name)} (ID: ${promptContextValue(id)})`,
    ).join(", "),
  }) satisfies PromptsAndArgs["reintersect-agent"];

export interface LoadAgentPromptContextOptions {
  chatId: string;
  memberId: string;
  onlyCircleIds?: ReadonlyArray<string>;
}

export const loadAgentPromptContext = Effect.fn("ai.loadAgentPromptContext")(function* ({
  chatId,
  memberId,
  onlyCircleIds,
}: LoadAgentPromptContextOptions) {
  const db = yield* PrismaService;

  const member = yield* db.member
    .findUnique({
      where: {
        id: memberId,
        deactivated: false,
      },
      select: { id: true, organizationId: true, userId: true },
    })
    .pipe(Effect.andThen(Option.fromNullable));

  const [user, organization, teamMember] = yield* Effect.all(
    [
      db.user.findUnique({
        where: { id: member.userId },
        select: { id: true, firstName: true, lastName: true, email: true },
      }),
      db.organization.findUnique({
        where: { id: member.organizationId },
        select: { id: true, name: true },
      }),
      db.teamMember.findMany({
        where: {
          memberId: member.id,
          disabled: false,
          ...(onlyCircleIds !== undefined && { teamId: { in: [...onlyCircleIds] } }),
        },
        select: { team: { select: { id: true, name: true } } },
      }),
    ],
    { concurrency: "unbounded" },
  );

  if (!(user && organization)) {
    return yield* new GenericError({ message: "User, organization, or team member not found" });
  }

  return {
    organization,
    promptVariables: makeAgentPromptVariables({
      circles: teamMember.map(({ team }) => team),
      conversationId: chatId,
      user,
      workspace: organization,
    }),
    user,
    userData: {
      memberId,
      orgId: organization.id,
      userId: user.id,
    },
  };
});

export interface CompileAgentPromptOptions {
  organization: AgentPromptVariableContext["workspace"];
  promptVariables: ReintersectAgentPromptArgs;
  purpose: AgentConversationPurpose;
  user: AgentPromptVariableContext["user"];
}

export const compileAgentPrompt = Effect.fn("ai.compileAgentPrompt")(function* ({
  organization,
  promptVariables,
  purpose,
  user,
}: CompileAgentPromptOptions) {
  const posthog = yield* PosthogService;

  const prompt = promptSelection(purpose);

  const codingRollout = Effect.if(dev, {
    onTrue: () => Effect.succeed(true),
    onFalse: () =>
      posthog
        .isFeatureEnabled("vercel-sandbox-coding-agent", {
          distinctId: user.id,
          groups: { organization: organization.id },
          groupProperties: { organization: { name: organization.name } },
        })
        .pipe(
          Effect.catchAllCause((cause) =>
            Effect.logWarning(
              "Could not evaluate the Vercel Sandbox coding-agent rollout flag",
              cause,
            ).pipe(Effect.as(false)),
          ),
        ),
  });
  const publishedPrompt = Effect.if(dev, {
    onTrue: () =>
      Effect.succeed({
        compiledPrompt: prompt.devPrompt({
          agentSessionUrl: promptVariables.agentSessionUrl,
          userFirstName: user.firstName ?? "",
          workspaceName: organization.name,
        }),
        promptRef: DEV_PROMPT_REF,
      }),
    onFalse: () =>
      posthog.prompts.get(prompt.name, promptVariables).pipe(
        Effect.map((published) => ({
          compiledPrompt: published.compiledPrompt,
          promptRef: {
            name: published.prompt.name ?? prompt.name,
            version: published.prompt.version,
          },
        })),
      ),
  });

  const [codingEnabled, { compiledPrompt, promptRef }] = yield* Effect.all(
    [codingRollout, publishedPrompt],
    { concurrency: "unbounded" },
  );

  yield* Effect.logError("Agent prompt is missing the system metadata tag").pipe(
    Effect.unless(() => compiledPrompt.includes(SYSTEM_METADATA_OPEN_TAG)),
  );

  yield* Effect.logWarning(
    "Agent prompt predates the memory metadata paragraph; republish it in PostHog",
  ).pipe(Effect.unless(() => compiledPrompt.includes(MEMORY_METADATA_SENTENCE)));

  yield* Effect.logWarning(
    "Agent prompt predates the attachment marker paragraph; republish it in PostHog",
  ).pipe(Effect.unless(() => compiledPrompt.includes(ATTACHMENT_MARKER_SENTENCE)));

  return {
    codingEnabled,
    compiledPrompt: `${compiledPrompt}${codingEnabled ? `\n\n${CODING_AGENT_PROMPT}` : ""}\n\n${AGENT_RICH_RESPONSES_PROMPT}\n\n${EXTERNAL_REFERENCES_SECTION}\n\n${CUSTOM_EMOJI_NOTATION_SECTION}\n\n${CAPABILITY_SECTION}`,
    promptRef,
  };
});
