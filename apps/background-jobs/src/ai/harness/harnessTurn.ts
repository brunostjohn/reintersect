import type { HarnessAgentResumeSessionState } from "@ai-sdk/harness/agent";
import type { MemberAgentConversationHarnessSession } from "@reintersect/database/generatedClient";
import type { HarnessAgentSession } from "@reintersect/effect/ai";
import type { BuiltHarness, HarnessKind } from "@reintersect/effect/ai/harness";
import type { HarnessSandboxSession, VercelSandboxInstance } from "@reintersect/effect/services";
import type { TurnUser } from "#ai/agentTurnContext";
import type {
  HarnessTurn,
  OpenHarnessTurnError,
  OpenHarnessTurnOptions,
  OpenHarnessTurnServices,
} from "./types";
import { HarnessAgent } from "@reintersect/effect/ai";
import { HarnessAdapters } from "@reintersect/effect/ai/harness";
import { HarnessDisabledError, HarnessSandboxUnavailableError } from "@reintersect/effect/errors";
import { HARNESS_BRIDGE_PORT } from "@reintersect/effect/previewUrls";
import {
  agentHarnessesEnabled,
  CurrentUser,
  HarnessCredentialBrokerError,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Duration, Effect, HashSet, Option, Record, Ref, Schedule } from "effect";
import {
  appBuilderEnabled,
  appBuilderEnvironment,
  brokerAppBuilderAccess,
} from "#ai/tools/appBuilder/index";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { touchCodingSandboxTurn } from "#exports/services/codingRuntime";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { CodingWorkspace } from "#services/codingWorkspace";
import { SANDBOX_WORKSPACE_DIR } from "#services/codingWorkspaceTypes";
import { HarnessSessionBackup } from "#services/harnessSessionBackup";
import { HarnessSessions } from "#services/harnessSessions";
import { bridgeAlive, reapStaleBridges } from "./harnessBridgeProcesses";
import {
  HARNESS_PROVIDERS,
  keepCredentialFresh,
  resolveHarnessCredentials,
} from "./harnessCredentials";
import {
  brokerGithubAccess,
  configuresOwnGithubToken,
  githubEnvironment,
  githubPlaceholder,
} from "./harnessGithubAccess";
import { HARNESS_PATHS } from "./harnessPaths";
import { brokerRecallToken, recallEnvironment } from "./harnessRecallBroker";
import {
  credentialPlaceholders,
  hasBridge,
  resumeSecrets,
  storedResumeState,
  withoutBridge,
} from "./harnessResumeState";
import { clearTransformations, releaseHarnessTurn } from "./harnessTurnRelease";

const AUTH_ROUTING_VARIABLES = HashSet.make(
  "AI_GATEWAY_API_KEY",
  "AI_GATEWAY_BASE_URL",
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_BASE_URL",
  "ANTHROPIC_CUSTOM_HEADERS",
  "CLAUDE_CODE_OAUTH_TOKEN",
  "CODEX_API_KEY",
  "OPENAI_BASE_URL",
  "BRIDGE_CHANNEL_TOKEN",
  "REINTERSECT_API_KEY",
  "REINTERSECT_API_URL",
  "REINTERSECT_BASE_URL",
  "REINTERSECT_AGENT_HOME",
  "REINTERSECT_AGENT_RECALL_ONLY",
);

const STARTUP_TIMEOUT = Duration.minutes(3);
const KEEP_ALIVE_INTERVAL = Duration.minutes(10);
const SANDBOX_SESSION_TIMEOUT = Duration.minutes(35);

const DISABLED_MESSAGE = "This agent is not available for this member yet.";
const SANDBOX_UNAVAILABLE_MESSAGE = "The agent's sandbox could not be started.";
const NO_CREDENTIAL_RULE_MESSAGE =
  "The subscription could not be protected inside the sandbox, so the turn did not start.";

interface HarnessEnvironmentOptions {
  readonly conversationId: string;
  readonly user: TurnUser;
  readonly kind: HarnessKind;
  readonly harnessSessionId: string;
  readonly shellGit: Readonly<Record<string, string>>;
}

const harnessEnvironment = Effect.fn("harness.environment")(function* ({
  conversationId,
  user,
  kind,
  harnessSessionId,
  shellGit,
}: HarnessEnvironmentOptions) {
  const variables = yield* CodingEnvironmentVariables;

  const configured = yield* variables.personalAvailable(conversationId).pipe(
    Effect.flatMap((includePersonal) => variables.effective({}, includePersonal)),
    Effect.provideService(CurrentUser, user),
  );
  const [forwarded, dropped] = Record.partition(configured.values, (_value, name) =>
    HashSet.has(AUTH_ROUTING_VARIABLES, name),
  );

  yield* Effect.logWarning(
    "Dropped environment variables that would reroute agent authentication",
    {
      conversationId,
      names: Record.keys(dropped),
    },
  ).pipe(Effect.unless(() => Record.isEmptyRecord(dropped)));

  const github = configuresOwnGithubToken(forwarded)
    ? Option.none<string>()
    : Option.some(githubPlaceholder(harnessSessionId));

  return {
    environment: {
      ...shellGit,
      ...forwarded,
      ...Option.match(github, { onNone: () => ({}), onSome: githubEnvironment }),
      [HARNESS_PATHS[kind].configVariable]: HARNESS_PATHS[kind].configDirectory,
      ...recallEnvironment(harnessSessionId),
    },
    sensitiveValues: configured.sensitiveValues,
    github,
  };
});

interface KeepSandboxAliveOptions {
  readonly conversationId: string;
  readonly wrapper: VercelSandboxInstance;
}

const keepSandboxAlive = ({ conversationId, wrapper }: KeepSandboxAliveOptions) =>
  Effect.all(
    [
      wrapper.extendTimeout(Duration.toMillis(SANDBOX_SESSION_TIMEOUT)).pipe(
        logAndIgnoreFailure({
          label: "Failed to extend the harness sandbox session",
          context: { conversationId },
        }),
      ),
      touchCodingSandboxTurn({ conversationId }).pipe(
        logAndIgnoreFailure({
          label: "Failed to touch the harness coding sandbox turn",
          context: { conversationId },
        }),
      ),
    ],
    { discard: true },
  ).pipe(
    Effect.withSpan("harness.keepAlive"),
    Effect.schedule(Schedule.spaced(KEEP_ALIVE_INTERVAL)),
    Effect.forkScoped,
  );

export const loadHarnessSessionRow = Effect.fn("harness.loadSessionRow")(function* (
  options: OpenHarnessTurnOptions,
) {
  const sessions = yield* HarnessSessions;

  return yield* sessions.load(options.conversationId).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () =>
          sessions.create({
            conversationId: options.conversationId,
            instructions: options.instructionsForNewSession,
            toolSpecs: options.toolSpecsForNewSession,
          }),
        onSome: Effect.succeed,
      }),
    ),
  );
});

export interface StartHarnessSessionOptions<R> {
  readonly options: OpenHarnessTurnOptions;
  readonly row: MemberAgentConversationHarnessSession;
  readonly built: BuiltHarness;
  readonly harnessSandbox: HarnessSandboxSession;
  readonly resumeFrom: Option.Option<HarnessAgentResumeSessionState>;
  readonly release: (session: HarnessAgentSession) => Effect.Effect<void, never, R>;
}

export const startHarnessSession = Effect.fn("harness.startSession")(function* <R>({
  options,
  row,
  built,
  harnessSandbox,
  resumeFrom,
  release,
}: StartHarnessSessionOptions<R>) {
  const agent = new HarnessAgent({
    harness: built.harness,
    headers: built.headers,
    model: options.modelId,
    instructions: row.instructions,
    tools: options.tools,
    sandboxConfig: { workDir: "." },
  });
  const session = yield* Effect.acquireRelease(
    agent
      .createSession({
        sessionId: row.harnessSessionId,
        sandboxSession: harnessSandbox.session,
        resumeFrom: Option.getOrUndefined(resumeFrom),
      })
      .pipe(
        Effect.interruptible,
        Effect.onError(() => clearTransformations(harnessSandbox)),
      ),
    release,
  );
  const installed = yield* harnessSandbox.installedTransformations;

  if (Array.isEmptyReadonlyArray(installed))
    return yield* new HarnessCredentialBrokerError({ message: NO_CREDENTIAL_RULE_MESSAGE });

  return { agent, session, installed };
});

export const openHarnessTurn: (
  options: OpenHarnessTurnOptions,
) => Effect.Effect<HarnessTurn, OpenHarnessTurnError, OpenHarnessTurnServices> = Effect.fn(
  "harness.openTurn",
)(function* (options: OpenHarnessTurnOptions) {
  const workspace = yield* CodingWorkspace;
  const backup = yield* HarnessSessionBackup;
  const adapters = yield* HarnessAdapters;

  const { conversationId, user, kind, streamId } = options;

  yield* Effect.annotateCurrentSpan({ "harness.kind": kind, "conversation.id": conversationId });

  if (!(yield* agentHarnessesEnabled(user)))
    return yield* new HarnessDisabledError({ message: DISABLED_MESSAGE });

  const lease = yield* workspace.sandbox().pipe(
    Effect.provideService(CurrentUser, user),
    Effect.provideService(CodingConversationContext, { conversationId }),
    Effect.catchTag("CodingEnvironmentUnavailableError", () =>
      Effect.fail(new HarnessSandboxUnavailableError({ message: SANDBOX_UNAVAILABLE_MESSAGE })),
    ),
  );

  yield* lease.wrapper.clearCredentialRules;
  yield* lease.wrapper.ensurePorts([HARNESS_BRIDGE_PORT]);

  const row = yield* loadHarnessSessionRow(options);

  yield* backup.restoreIfNeeded({
    conversationId,
    sandbox: lease.wrapper,
    kind,
    harnessSessionId: row.harnessSessionId,
  });

  const credentials = yield* resolveHarnessCredentials({
    userId: user.userId,
    kind,
    conversationId,
    modelId: options.modelId,
  });
  const shellGit = yield* lease.shellGit.pipe(
    Effect.provideService(CurrentUser, user),
    Effect.provideService(CodingConversationContext, {
      conversationId,
      attributionMemberId: options.attributionMemberId,
    }),
  );
  const { environment, sensitiveValues, github } = yield* harnessEnvironment({
    conversationId,
    user,
    kind,
    harnessSessionId: row.harnessSessionId,
    shellGit,
  });
  const appBuilder = yield* appBuilderEnabled({ user, agentKind: kind, codingSandbox: true });
  const harnessSandbox = yield* lease.wrapper.harnessSession({
    workingDirectory: SANDBOX_WORKSPACE_DIR,
    environment: { ...environment, ...(appBuilder ? appBuilderEnvironment : {}) },
    credential: credentials.accessToken,
    logAnnotations: { conversationId },
    sensitiveValues,
  });
  const built = yield* adapters.build({
    kind,
    accessToken: credentials.accessToken,
    accountId: credentials.accountId,
    port: HARNESS_BRIDGE_PORT,
    reasoningEffort: options.reasoningEffort,
    startupTimeout: STARTUP_TIMEOUT,
  });

  const stored = Option.flatMap(Option.fromNullable(row.resumeState), storedResumeState);
  const keepBridge = yield* Effect.if(Option.exists(stored, hasBridge), {
    onTrue: () => bridgeAlive(lease.wrapper, kind),
    onFalse: () => Effect.succeed(false),
  });

  yield* reapStaleBridges({ conversationId, wrapper: lease.wrapper }).pipe(
    Effect.unless(() => keepBridge),
  );

  const { agent, session, installed } = yield* startHarnessSession({
    options,
    row,
    built,
    harnessSandbox,
    resumeFrom: Option.map(stored, (state) => (keepBridge ? state : withoutBridge(state))),
    release: (opened) =>
      releaseHarnessTurn({
        session: opened,
        harnessSandbox,
        conversationId,
        streamId,
        previous: stored,
      }),
  });
  const recallApiKey = yield* brokerRecallToken({
    harnessSandbox,
    conversationId,
    memberId: user.memberId,
    harnessSessionId: row.harnessSessionId,
  });
  yield* Effect.when(
    brokerAppBuilderAccess({ harnessSandbox, user, conversationId, placeholder: recallApiKey }),
    () => appBuilder,
  );
  yield* Effect.forEach(
    Option.toArray(github),
    (placeholder) =>
      brokerGithubAccess({
        harnessSandbox,
        orgId: user.orgId,
        sandboxId: lease.row.id,
        placeholder,
      }),
    { discard: true },
  );
  const currentToken = yield* Ref.make(credentials.accessToken);
  const credential = yield* keepCredentialFresh({
    userId: user.userId,
    kind,
    accountRowId: credentials.accountRowId,
    conversationId,
    current: currentToken,
    reissue: (next) => harnessSandbox.reissueCredential(next).pipe(Effect.uninterruptible),
  });

  yield* keepSandboxAlive({ conversationId, wrapper: lease.wrapper });

  return {
    agent,
    session,
    secrets: Array.dedupe([
      ...sensitiveValues,
      ...Option.match(stored, { onNone: () => [], onSome: resumeSecrets }),
      ...credentialPlaceholders(installed),
      recallApiKey,
      ...Option.toArray(github),
    ]),
    row,
    provider: HARNESS_PROVIDERS[kind],
    accountRowId: Option.some(credentials.accountRowId),
    harnessSandbox,
    credential,
  } satisfies HarnessTurn;
});
