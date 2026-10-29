import type { AgentConversationPurpose } from "@reintersect/effect/schema";
import type {
  FreshnessOutcome,
  IntegrationFreshness,
  WorkspaceIntegrationFreshness,
} from "@reintersect/effect/services";
import type { ModelMessage } from "ai";
import type { Context } from "effect";
import type { MemoryProfileEntry, MemoryTodayEntry } from "#ai/prompts/index";
import type { AgentChatStoryLinesOptions } from "#ai/storiesContext";
import type { ChatReaderSet } from "#ai/tools/audience";
import type { MemoryContext } from "#services/memoryContext";
import {
  CurrentUser,
  Integrations,
  readWorkspaceIntegration,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { redactSecrets } from "@reintersect/effect/utils";
import { Array, Effect, Either, Option } from "effect";
import { loadCircleBookmarksContext } from "#ai/circleBookmarksContext";
import { customEmojiLegendContext } from "#ai/customEmojiContext";
import { executionBriefContext } from "#ai/executionResources";
import {
  answerStyleSection,
  favouritesSection,
  MEMORY_CONVERSATION_SEARCH_LINES,
  MEMORY_EXTRAS_SECTION,
  MEMORY_REPOSITORY_LINES,
  MEMORY_SECTION,
  memoryProfilesBlock,
  promptProfileText,
  RECENT_ACTIVITY_SECTION,
  todaySection,
} from "#ai/prompts/index";
import { storiesSection } from "#ai/prompts/storiesSection";
import { resolveSensitiveValues } from "#ai/sensitiveValues";
import { agentChatStoryLines } from "#ai/storiesContext";
import { loadChatReaders } from "#ai/tools/chatReaders";
import { memoryExtrasEnabled } from "#memory/extrasFlag";
import { memoryEnabled } from "#memory/flag";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { loadConversationPrivacy } from "#services/conversationPrivacy";
import { loadMemberFavourites } from "#services/memberFavourites";
import { EMPTY_MEMORY_CONTEXT, loadMemoryContext } from "#services/memoryContext";
import { CODING_GITHUB_ACCESS_PROMPT } from "./codingPrompt";

export type TurnUser = Context.Tag.Service<typeof CurrentUser>;

interface EnvironmentPolicy {
  readonly codingEnabled: boolean;
  readonly names: ReadonlyArray<string>;
  readonly personalAvailable: boolean;
  readonly sensitiveValues: ReadonlyArray<string>;
}

export const refreshIntegrations = Effect.fn("ai.agentTurnContext.refreshIntegrations")(function* (
  user: TurnUser,
) {
  const integrations = yield* Integrations;
  const workspaceIntegrations = yield* WorkspaceIntegrations;

  const [member, workspace] = yield* Effect.all(
    [
      integrations.ensureFreshForMember({ memberId: user.memberId }),
      workspaceIntegrations.ensureFreshForOrg({ orgId: user.orgId }),
    ],
    { concurrency: "unbounded" },
  );

  const freshness: ReadonlyArray<
    FreshnessOutcome<IntegrationFreshness | WorkspaceIntegrationFreshness>
  > = [...member, ...workspace];

  yield* Effect.forEach(
    Array.filterMap(freshness, ({ provider, outcome }) =>
      Either.isLeft(outcome)
        ? Option.some({
            provider,
            errorTag: outcome.left._tag,
            causeTag: outcome.left.cause._tag,
          })
        : Option.none(),
    ),
    (failure) =>
      Effect.logWarning("Could not refresh an integration before the agent run", failure),
    { discard: true },
  );
});

interface EnvironmentPolicyOptions {
  readonly codingEnabled: boolean;
  readonly personalAvailable: boolean;
  readonly user: TurnUser;
}

const loadEnvironmentPolicy = Effect.fn("ai.agentTurnContext.environmentPolicy")(function* ({
  codingEnabled,
  personalAvailable,
  user,
}: EnvironmentPolicyOptions) {
  const codingEnvironmentVariables = yield* CodingEnvironmentVariables;

  const [names, sensitiveValues] = yield* Effect.all(
    [
      codingEnabled
        ? codingEnvironmentVariables
            .listNames(personalAvailable)
            .pipe(Effect.provideService(CurrentUser, user))
        : Effect.succeed<ReadonlyArray<string>>([]),
      resolveSensitiveValues({ personalAvailable, user }),
    ],
    { concurrency: "unbounded" },
  );

  return { codingEnabled, names, personalAvailable, sensitiveValues } satisfies EnvironmentPolicy;
});

const environmentContext = ({ codingEnabled, names, personalAvailable }: EnvironmentPolicy) => {
  if (!codingEnabled) return "";

  const details = [
    names.length === 0
      ? ""
      : `${personalAvailable ? "Available environment variable names" : "Available workspace environment variable names"}: ${names.join(", ")}. Their values are secret and must never be printed or persisted.`,
    personalAvailable
      ? ""
      : "Personal environment variables are unavailable because this conversation is shared.",
  ].filter(Boolean);

  return details.length === 0 ? "" : `\n\n## Trusted execution environment\n${details.join(" ")}`;
};

const loadFavouritesContext = (privateConversation: boolean, user: TurnUser) =>
  Effect.if(privateConversation, {
    onTrue: () =>
      loadMemberFavourites().pipe(
        Effect.provideService(CurrentUser, user),
        Effect.map(favouritesSection),
        Effect.map((section) => (section === "" ? "" : `\n\n${section}`)),
      ),
    onFalse: () => Effect.succeed(""),
  });

const loadCustomEmojiContext = (
  orgId: string,
  contextMessages: ReadonlyArray<ModelMessage> | undefined,
) =>
  Option.match(Option.fromNullable(contextMessages), {
    onNone: () => Effect.succeed(""),
    onSome: (messages) =>
      customEmojiLegendContext({ orgId, messages }).pipe(
        Effect.map((legend) => (legend === "" ? "" : `\n\n${legend}`)),
      ),
  });

const loadStoriesContext = (options: AgentChatStoryLinesOptions) =>
  agentChatStoryLines(options).pipe(
    Effect.map((lines) => storiesSection({ place: "this chat", lines })),
    Effect.map((section) => (section === "" ? "" : `\n\n${section}`)),
  );

interface MemorySuffixOptions {
  readonly codingEnabled: boolean;
  readonly extras: boolean;
  readonly memory: MemoryContext;
  readonly sensitiveValues: ReadonlyArray<string>;
}

const memorySuffix = ({ codingEnabled, extras, memory, sensitiveValues }: MemorySuffixOptions) => {
  const safeEntry = ({ name, summary }: MemoryProfileEntry) => ({
    name,
    summary: promptProfileText(redactSecrets(summary, sensitiveValues)),
  });
  const profiles = memoryProfilesBlock({
    member: memory.profiles.member === undefined ? undefined : safeEntry(memory.profiles.member),
    circles: Array.map(memory.profiles.circles, safeEntry),
    workspace:
      memory.profiles.workspace === undefined ? undefined : safeEntry(memory.profiles.workspace),
    knowHow: memory.profiles.knowHow === undefined ? undefined : safeEntry(memory.profiles.knowHow),
    repositories: Array.map(memory.profiles.repositories, safeEntry),
  });
  const conversationLines = extras ? `\n\n${MEMORY_CONVERSATION_SEARCH_LINES}` : "";
  const repositoryLines = codingEnabled ? `\n\n${MEMORY_REPOSITORY_LINES}` : "";
  const extrasLines = extras ? `\n\n${MEMORY_EXTRAS_SECTION}` : "";
  const safeDated = ({ id, text, date }: MemoryTodayEntry) => ({
    id,
    date,
    text: redactSecrets(text, sensitiveValues),
  });
  const today =
    memory.today === undefined
      ? ""
      : todaySection({
          date: memory.today.date,
          due: Array.map(memory.today.due, safeDated),
          expiring: Array.map(memory.today.expiring, safeDated),
        });
  const answerStyle =
    memory.answerStyle === undefined
      ? ""
      : answerStyleSection({
          firstName: memory.answerStyle.firstName,
          rules: Array.map(memory.answerStyle.rules, (rule) =>
            redactSecrets(rule, sensitiveValues),
          ),
        });

  return `\n\n${MEMORY_SECTION}${conversationLines}${repositoryLines}${extrasLines}${profiles === "" ? "" : `\n\n${profiles}`}${today === "" ? "" : `\n\n${today}`}${answerStyle === "" ? "" : `\n\n${answerStyle}`}`;
};

const githubAccessContext = Effect.fn("ai.agentTurnContext.githubAccessContext")(function* (
  codingEnabled: boolean,
  user: TurnUser,
) {
  if (!codingEnabled) return "";

  return yield* readWorkspaceIntegration({ orgId: user.orgId, provider: "Github" }).pipe(
    Effect.map((integration) =>
      Option.exists(integration, ({ status }) => status === "Active")
        ? `\n\n${CODING_GITHUB_ACCESS_PROMPT}`
        : "",
    ),
    Effect.catchTag("IntegrationProviderError", (error) =>
      Effect.logWarning("Left the sandbox GitHub prompt out after a failed integration read", {
        causeTag: error.cause._tag,
      }).pipe(Effect.as("")),
    ),
  );
});

export interface AgentTurnContextOptions {
  readonly codingEnabled: boolean;
  readonly chatId: string;
  readonly continuationRepositoryIds: ReadonlyArray<string>;
  readonly contextMessages?: ReadonlyArray<ModelMessage>;
  readonly initiatedFromPostId?: string | null;
  readonly purpose: AgentConversationPurpose;
  readonly user: TurnUser;
}

export const loadAgentTurnContext = Effect.fn("ai.loadAgentTurnContext")(function* ({
  codingEnabled,
  chatId,
  continuationRepositoryIds,
  contextMessages,
  initiatedFromPostId,
  purpose,
  user,
}: AgentTurnContextOptions) {
  const [privateConversation, memoryAvailable, extrasEnabled] = yield* Effect.all(
    [
      loadConversationPrivacy(chatId).pipe(Effect.provideService(CurrentUser, user)),
      memoryEnabled({ organizationId: user.orgId, userId: user.userId }),
      memoryExtrasEnabled({ organizationId: user.orgId, userId: user.userId }),
      refreshIntegrations(user),
    ],
    { concurrency: "unbounded" },
  );

  const sharedChatReaders = Effect.if(privateConversation, {
    onTrue: () => Effect.succeed(Option.none<ChatReaderSet>()),
    onFalse: () => Effect.asSome(loadChatReaders({ conversationId: chatId, user })),
  });
  const [
    environmentPolicy,
    executionBrief,
    circleBookmarksContext,
    storiesContext,
    favouritesContext,
    customEmojiContext,
    githubContext,
    memory,
    chatReaders,
  ] = yield* Effect.all(
    [
      loadEnvironmentPolicy({ codingEnabled, personalAvailable: privateConversation, user }),
      executionBriefContext({ initiatedFromPostId, purpose, user }),
      loadCircleBookmarksContext({ initiatedFromPostId, purpose, user }),
      loadStoriesContext({ chatId, privateConversation, user }),
      loadFavouritesContext(privateConversation, user),
      loadCustomEmojiContext(user.orgId, contextMessages),
      githubAccessContext(codingEnabled, user),
      memoryAvailable
        ? loadMemoryContext({
            conversationId: chatId,
            privateConversation,
            codingEnabled,
            continuationRepositoryIds,
            user,
          })
        : Effect.succeed(EMPTY_MEMORY_CONTEXT),
      sharedChatReaders,
    ],
    { concurrency: "unbounded" },
  );
  const memoryExtrasAvailable = memoryAvailable && extrasEnabled && !memory.connectedCircle;
  const recentActivityContext = privateConversation ? `\n\n${RECENT_ACTIVITY_SECTION}` : "";
  const memoryContext = memoryAvailable
    ? memorySuffix({
        codingEnabled,
        extras: memoryExtrasAvailable,
        memory,
        sensitiveValues: environmentPolicy.sensitiveValues,
      })
    : "";

  return {
    chatReaders,
    memoryAvailable,
    memoryExtrasAvailable,
    privateConversation,
    sensitiveValues: environmentPolicy.sensitiveValues,
    promptSuffix: `${environmentContext(environmentPolicy)}${executionBrief}${circleBookmarksContext}${storiesContext}${favouritesContext}${customEmojiContext}${recentActivityContext}${memoryContext}${githubContext}`,
    memory,
  };
});
