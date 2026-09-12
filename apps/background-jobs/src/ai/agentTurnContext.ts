import type {
  FreshnessOutcome,
  IntegrationFreshness,
  WorkspaceIntegrationFreshness,
} from "@reintersect/effect/services";
import type { Context, Runtime } from "effect";
import { createHash } from "node:crypto";
import {
  Composio,
  CurrentUser,
  composioWorkspaceUserId,
  Integrations,
  readWorkspaceIntegration,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { Array, Effect, Either, Option, Order, pipe } from "effect";
import { authTypesCacheKey } from "#ai/dualComposio/authTypesCache";
import { buildDualComposioTools } from "#ai/dualComposio/wrap";
import { favouritesSection, RECENT_ACTIVITY_SECTION } from "#ai/prompts/index";
import { resolveSensitiveValues } from "#ai/sensitiveValues";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { loadConversationPrivacy } from "#services/conversationPrivacy";
import { loadMemberFavourites } from "#services/memberFavourites";
import { CODING_GITHUB_ACCESS_PROMPT } from "./codingPrompt";

type TurnUser = Context.Tag.Service<typeof CurrentUser>;

interface EnvironmentPolicy {
  readonly names: ReadonlyArray<string>;
  readonly personalAvailable: boolean;
  readonly sensitiveValues: ReadonlyArray<string>;
}

const memberConnectionIdentity = ({ connectionId, tokenExpiresAt }: IntegrationFreshness) =>
  `${connectionId}:${tokenExpiresAt?.getTime() ?? 0}`;

const workspaceConnectionIdentity = ({
  integrationId,
  tokenExpiresAt,
}: WorkspaceIntegrationFreshness) => `${integrationId}:${tokenExpiresAt?.getTime() ?? 0}`;

const freshnessDigest = <F>(
  outcomes: ReadonlyArray<FreshnessOutcome<F>>,
  identify: (freshness: F) => string,
) =>
  pipe(
    outcomes,
    Array.map(({ provider, outcome }) =>
      Either.match(outcome, {
        onLeft: (error) => `${provider}:failed:${error._tag}`,
        onRight: Option.match({
          onNone: () => `${provider}:absent`,
          onSome: (freshness: F) => `${provider}:${identify(freshness)}`,
        }),
      }),
    ),
    Array.sort(Order.string),
    Array.join("|"),
  );

const refreshIntegrations = Effect.fn("ai.agentTurnContext.refreshIntegrations")(function* (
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

  return createHash("sha256")
    .update(
      `${freshnessDigest(member, memberConnectionIdentity)}#${freshnessDigest(workspace, workspaceConnectionIdentity)}`,
    )
    .digest("hex")
    .slice(0, 32);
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

  return yield* Effect.if(codingEnabled, {
    onTrue: () =>
      Effect.all(
        [
          codingEnvironmentVariables
            .listNames(personalAvailable)
            .pipe(Effect.provideService(CurrentUser, user)),
          resolveSensitiveValues({ personalAvailable, user }),
        ],
        { concurrency: "unbounded" },
      ).pipe(
        Effect.map(
          ([names, sensitiveValues]): EnvironmentPolicy => ({
            names,
            personalAvailable,
            sensitiveValues,
          }),
        ),
      ),
    onFalse: (): Effect.Effect<EnvironmentPolicy> =>
      Effect.succeed({ names: [], personalAvailable: true, sensitiveValues: [] }),
  });
});

const environmentContext = ({ names, personalAvailable }: EnvironmentPolicy) => {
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

interface ComposioToolsOptions<R> {
  readonly blockGithubMutations: boolean;
  readonly connectionFingerprint: string;
  readonly runtime: Runtime.Runtime<R>;
  readonly user: TurnUser;
}

const openComposioTools = Effect.fn("ai.agentTurnContext.composioTools")(function* <R>({
  blockGithubMutations,
  connectionFingerprint,
  runtime,
  user,
}: ComposioToolsOptions<R>) {
  const composio = yield* Composio;

  const [personal, workspace] = yield* Effect.all(
    [
      composio.create(user.memberId, { manageConnections: false }),
      composio.create(composioWorkspaceUserId(user.orgId), { manageConnections: false }),
    ],
    { concurrency: "unbounded" },
  );
  const sessions = { personal, workspace };
  const tools = yield* buildDualComposioTools({
    blockGithubMutations,
    sessions,
    runtime,
    authTypesCacheKey: authTypesCacheKey({
      memberId: user.memberId,
      orgId: user.orgId,
      connectionFingerprint,
    }),
  });

  return { sessions, tools };
});

export interface AgentTurnContextOptions<R> {
  readonly codingEnabled: boolean;
  readonly chatId: string;
  readonly user: TurnUser;
  readonly runtime: Runtime.Runtime<R>;
}

export const loadAgentTurnContext = Effect.fn("ai.loadAgentTurnContext")(function* <R>({
  codingEnabled,
  chatId,
  user,
  runtime,
}: AgentTurnContextOptions<R>) {
  const [privateConversation, connectionFingerprint] = yield* Effect.all(
    [
      loadConversationPrivacy(chatId).pipe(Effect.provideService(CurrentUser, user)),
      refreshIntegrations(user),
    ],
    { concurrency: "unbounded" },
  );

  const [environmentPolicy, favouritesContext, githubContext, composio] = yield* Effect.all(
    [
      loadEnvironmentPolicy({ codingEnabled, personalAvailable: privateConversation, user }),
      loadFavouritesContext(privateConversation, user),
      githubAccessContext(codingEnabled, user),
      openComposioTools({
        blockGithubMutations: codingEnabled,
        connectionFingerprint,
        runtime,
        user,
      }),
    ],
    { concurrency: "unbounded" },
  );
  const recentActivityContext = privateConversation ? `\n\n${RECENT_ACTIVITY_SECTION}` : "";

  return {
    privateConversation,
    sensitiveValues: environmentPolicy.sensitiveValues,
    promptSuffix: `${environmentContext(environmentPolicy)}${favouritesContext}${recentActivityContext}${githubContext}`,
    sessions: composio.sessions,
    composioTools: composio.tools,
  };
});
