import type { AgentConversationPurpose } from "@reintersect/effect/schema";
import type { AiPromptRef } from "@reintersect/effect/services";
import type { PromptsAndArgs } from "@reintersect/effect/types";
import { PrismaService } from "@reintersect/database";
import { dev } from "@reintersect/effect";
import { GenericError } from "@reintersect/effect/errors";
import { getAgentConversationPermalink } from "@reintersect/effect/schema";
import { PosthogService } from "@reintersect/effect/services";
import { appUrl, SYSTEM_METADATA_OPEN_TAG } from "@reintersect/effect/utils";
import { Array, Effect, Match, Option } from "effect";
import { AGENT_MARKDOWN_CATALOG_PROMPT } from "./markdown";
import { DEV_EXECUTE_PROMPT, DEV_PROMPT, promptContextValue } from "./prompts";

const DEV_PROMPT_REF: AiPromptRef = { name: "dev-prompt" };

export interface PreparePromptsOptions {
  chatId: string;
  memberId: string;
  purpose: AgentConversationPurpose;
}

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

export const preparePromptsAndUserData = Effect.fn("ai.preparePromptsAndUserData")(function* ({
  chatId,
  memberId,
  purpose,
}: PreparePromptsOptions) {
  const db = yield* PrismaService;
  const posthog = yield* PosthogService;

  const { user, organization, teamMember } = yield* db.member
    .findUnique({
      where: {
        id: memberId,
        deactivated: false,
      },
      select: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        organization: {
          select: { id: true, name: true },
        },
        teamMember: {
          where: { disabled: false },
          select: {
            team: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
    })
    .pipe(Effect.andThen(Option.fromNullable));

  if (!(user && organization && teamMember && user.id && organization.id)) {
    return yield* new GenericError({ message: "User, organization, or team member not found" });
  }

  const promptVariables = makeAgentPromptVariables({
    circles: teamMember.map(({ team }) => team),
    conversationId: chatId,
    user,
    workspace: organization,
  });

  const prompt = promptSelection(purpose);
  const { compiledPrompt, promptRef } = yield* Effect.if(dev, {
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

  yield* Effect.logError("Agent prompt is missing the system metadata tag").pipe(
    Effect.unless(() => compiledPrompt.includes(SYSTEM_METADATA_OPEN_TAG)),
  );

  return {
    compiledPrompt: `${compiledPrompt}\n\n${AGENT_MARKDOWN_CATALOG_PROMPT}`,
    promptRef,
    userData: {
      memberId,
      orgId: organization.id,
      userId: user.id,
    },
  };
});
