import type {
  HarnessV1,
  HarnessV1NetworkSandboxSession,
  HarnessV1RequestTransformation,
  HarnessV1ResumeSessionState,
} from "@ai-sdk/harness";
import type { HarnessJsonObject, HarnessToolSpecsPayload } from "@reintersect/database";
import type { BuildHarnessOptions } from "@reintersect/effect/ai/harness";
import type { HarnessSandboxSession, VercelSandboxInstance } from "@reintersect/effect/services";
import type { CodingSandboxLease } from "#services/codingWorkspaceTypes";
import type { IssueHarnessRecallTokenOptions } from "#services/harnessSessionTypes";
import type { OpenHarnessTurnOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { HarnessAdapters } from "@reintersect/effect/ai/harness";
import { HarnessDisabledError, HarnessSandboxUnavailableError } from "@reintersect/effect/errors";
import {
  HarnessCredentialBrokerError,
  PosthogService,
  readAppBuilderToken,
  UserModelCredentialsProvider,
  VercelSandboxOperationFailedError,
} from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { agentRecallTokenHash } from "@reintersect/effect/utils";
import {
  Deferred,
  Duration,
  Effect,
  Fiber,
  Layer,
  Option,
  Record,
  Redacted,
  TestClock,
} from "effect";
import { vi } from "vitest";
import { CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { HarnessBackupSchedulerLive } from "#services/codingRuntimeScheduler";
import { CodingWorkspace } from "#services/codingWorkspace";
import { GithubCoding } from "#services/githubCoding";
import { HarnessSessionBackup } from "#services/harnessSessionBackup";
import { HarnessSessions } from "#services/harnessSessions";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { githubPlaceholder } from "./harnessGithubAccess";
import { recallEnvironment } from "./harnessRecallBroker";
import { openHarnessTurn } from "./harnessTurn";

vi.mock("@reintersect/effect/services", async (importOriginal) => {
  const services = await importOriginal<typeof import("@reintersect/effect/services")>();
  const effect = await import("effect");

  return {
    ...services,
    agentHarnessesEnabled: ({
      orgId,
      userId,
    }: {
      readonly orgId: string;
      readonly userId: string;
    }) =>
      effect.Effect.flatMap(services.PosthogService, (posthog) =>
        posthog.isFeatureEnabled(services.AGENT_HARNESSES_FLAG, {
          distinctId: userId,
          groups: { organization: orgId },
        }),
      ),
  };
});

const appBuilder = vi.hoisted(() => ({ enabled: false }));

vi.mock("#ai/tools/appBuilder/access", async () => {
  const effect = await import("effect");

  return { appBuilderEnabled: () => effect.Effect.sync(() => appBuilder.enabled) };
});

const REAL_TOKEN = "real-subscription-token";
const BOUND_ACCOUNT = {
  id: "claude-account-1",
  provider: "AnthropicClaudeCode",
  createdAt: new Date(0),
  refreshFailedAt: Option.none(),
  limitedUntil: Option.none(),
  session: Option.none(),
  weekly: Option.none(),
  usingExtraUsage: false,
  usageObservedAt: Option.none(),
  kind: Option.none(),
  scoped: [],
} as const;
const NEW_PLACEHOLDER = `aisdkhc_${"n".repeat(43)}`;
const STORED_PLACEHOLDER = `aisdkhc_${"s".repeat(43)}`;
const RECALL_ENVIRONMENT = recallEnvironment("harness-session-1");
const GITHUB_TOKEN = "real-github-token";
const GITHUB_PLACEHOLDER = githubPlaceholder("harness-session-1");
const GITHUB_ENVIRONMENT = { GH_TOKEN: GITHUB_PLACEHOLDER, GITHUB_TOKEN: GITHUB_PLACEHOLDER };
const SHELL_GIT_ENVIRONMENT = {
  GIT_AUTHOR_NAME: "Ada Lovelace",
  GIT_AUTHOR_EMAIL: "ada@example.com",
  GIT_CONFIG_COUNT: "1",
};
const TOOL_SPECS: HarnessToolSpecsPayload = [
  { name: "SearchReintersect", description: "Search the workspace.", inputSchema: {} },
];

const CREDENTIAL_RULE: HarnessV1RequestTransformation = {
  match: {
    host: "api.anthropic.com",
    headers: [{ key: { exact: "Authorization" }, value: { exact: `Bearer ${NEW_PLACEHOLDER}` } }],
  },
  transform: { headers: { Authorization: `Bearer ${REAL_TOKEN}` } },
};

const STORED_DATA = {
  claudeSessionId: "claude-1",
  bridge: { port: 3198, token: "bridge-token-1", lastSeenEventId: 4 },
  sandboxCredentialEnvironment: { CLAUDE_CODE_OAUTH_TOKEN: STORED_PLACEHOLDER },
};

const STORED_STATE = {
  type: "resume-session",
  harnessId: "claude-code",
  specificationVersion: "harness-v1",
  data: STORED_DATA,
  continueFrom: {
    type: "continue-turn",
    harnessId: "claude-code",
    specificationVersion: "harness-v1",
    data: { claudeSessionId: "claude-1" },
  },
} satisfies HarnessJsonObject;

const DETACHED_DATA = {
  claudeSessionId: "claude-2",
  bridge: { port: 3198, token: "bridge-token-2", lastSeenEventId: 9 },
};

const DETACHED_STATE: HarnessV1ResumeSessionState = {
  type: "resume-session",
  harnessId: "claude-code",
  specificationVersion: "harness-v1",
  data: DETACHED_DATA,
  continueFrom: {
    type: "continue-turn",
    harnessId: "claude-code",
    specificationVersion: "harness-v1",
    data: { claudeSessionId: "claude-2" },
  },
};

const OPTIONS: OpenHarnessTurnOptions = {
  conversationId: "conversation-1",
  user: { memberId: "member-1", orgId: "org-1", userId: "user-1" },
  kind: "claudeCode",
  modelId: "claude-opus-5-5",
  reasoningEffort: "high",
  tools: {},
  instructionsForNewSession: "Work inside the sandbox.",
  toolSpecsForNewSession: TOOL_SPECS,
  streamId: "stream-1",
};

const sessionRow = (resumeState: HarnessJsonObject | null) => ({
  conversationId: OPTIONS.conversationId,
  harnessSessionId: "harness-session-1",
  resumeState,
  instructions: "Frozen instructions.",
  toolSpecs: TOOL_SPECS,
  deliveredThrough: null,
  contextDigest: null,
  backupKey: null,
  backupAt: null,
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

type SessionRow = ReturnType<typeof sessionRow>;

interface FixtureOptions {
  readonly flagOn?: boolean;
  readonly sandboxUnavailable?: boolean;
  readonly row?: SessionRow | null;
  readonly bridgeAlive?: boolean;
  readonly staleBridges?: number;
  readonly installed?: ReadonlyArray<HarnessV1RequestTransformation>;
  readonly detachFails?: boolean;
  readonly clearFails?: boolean;
  readonly values?: Readonly<Record<string, string>>;
  readonly githubToken?: string | null;
  readonly repositoryIds?: ReadonlyArray<string>;
}

interface MintRequest {
  readonly orgId: string;
  readonly repositoryIds: ReadonlyArray<string>;
}

const rejects = (message: string) => () => Promise.reject(new Error(message));

const sandboxCommandCall = (command: string) => {
  if (command.includes("kill -KILL")) return "reapBridges";
  if (command.includes("/dev/tcp/")) return "probePort";
  return "probeBridge";
};

const fixture = (options: FixtureOptions = {}) => {
  const calls: Array<string> = [];
  const environments: Array<Readonly<Record<string, string>>> = [];
  const started: Array<HarnessV1ResumeSessionState | undefined> = [];
  const saved: Array<Option.Option<HarnessJsonObject>> = [];
  const cleared: Array<ReadonlyArray<HarnessV1RequestTransformation>> = [];
  const created: Array<{ readonly instructions: string; readonly toolSpecs: unknown }> = [];
  const commands: Array<string> = [];
  const builds: Array<BuildHarnessOptions> = [];
  const added: Array<ReadonlyArray<HarnessV1RequestTransformation>> = [];
  const issued: Array<IssueHarnessRecallTokenOptions> = [];
  const revoked: Array<string> = [];
  const minted: Array<MintRequest> = [];
  const row = options.row === undefined ? null : options.row;
  const values = options.values ?? { DATABASE_URL: "postgres://secret-database" };

  const harness: HarnessV1 = {
    specificationVersion: "harness-v1",
    harnessId: "claude-code",
    builtinTools: {},
    doStart: ({ sessionId, resumeFrom }) => {
      calls.push("createSession");
      started.push(resumeFrom);

      return Promise.resolve({
        sessionId,
        isResume: resumeFrom !== undefined,
        doPromptTurn: rejects("prompt failed"),
        doContinueTurn: rejects("continue failed"),
        doCompact: rejects("compact failed"),
        doSuspendTurn: rejects("suspend failed"),
        doDetach: () => {
          calls.push("detach");

          return options.detachFails === true
            ? Promise.reject(new Error("bridge closed"))
            : Promise.resolve(DETACHED_STATE);
        },
        doStop: rejects("stop failed"),
        doDestroy: rejects("destroy failed"),
      });
    },
  };

  const networkSession = {
    description: "fake sandbox",
    defaultWorkingDirectory: "/reintersect/sandbox",
    run: () => Promise.resolve({ exitCode: 0, stdout: "", stderr: "" }),
    setRequestTransformations: (transformations: ReadonlyArray<HarnessV1RequestTransformation>) => {
      calls.push("clearTransformations");
      cleared.push(transformations);

      return Promise.resolve();
    },
    addRequestTransformations: (transformations: ReadonlyArray<HarnessV1RequestTransformation>) => {
      calls.push("addRequestTransformations");
      added.push(transformations);

      return Promise.resolve();
    },
  } as unknown as HarnessV1NetworkSandboxSession;

  const harnessSandbox: HarnessSandboxSession = {
    installedTransformations: Effect.sync(() => {
      calls.push("installedTransformations");

      return options.installed ?? [CREDENTIAL_RULE];
    }),
    reissueCredential: () => Effect.void,
    withdrawRequestTransformations: () => Effect.void,
    session: networkSession,
  };

  const wrapper = {
    clearCredentialRules:
      options.clearFails === true
        ? Effect.fail(
            new VercelSandboxOperationFailedError({
              message: "The Vercel sandbox operation failed",
              operation: "sandbox.clearCredentialRules",
            }),
          )
        : Effect.sync(() => calls.push("clearCredentialRules")),
    ensurePorts: () => Effect.sync(() => calls.push("ensurePorts")),
    harnessSession: ({ environment }: { readonly environment: Readonly<Record<string, string>> }) =>
      Effect.sync(() => {
        calls.push("harnessSession");
        environments.push(environment);

        return harnessSandbox;
      }),
    executeCommand: ({ command }: { readonly command: string }) =>
      Effect.sync(() => {
        const call = sandboxCommandCall(command);

        calls.push(call);
        commands.push(command);

        return {
          commandId: "command-1",
          exitCode: call === "probeBridge" && options.bridgeAlive !== true ? 1 : 0,
          output: "",
          stderr: "",
          stdout: call === "reapBridges" ? String(options.staleBridges ?? 0) : "",
        };
      }),
    extendTimeout: () => Effect.sync(() => calls.push("extendTimeout")),
  } as unknown as VercelSandboxInstance;

  const lease = {
    wrapper,
    row: { id: "sandbox-1" },
    shellGit: Effect.succeed(SHELL_GIT_ENVIRONMENT),
  } as unknown as CodingSandboxLease;

  const layer = Layer.mergeAll(
    Layer.succeed(PosthogService, {
      isFeatureEnabled: () =>
        Effect.sync(() => {
          calls.push("flag");

          return options.flagOn ?? true;
        }),
    } as never),
    Layer.succeed(CodingWorkspace, {
      sandbox: () =>
        options.sandboxUnavailable === true
          ? Effect.fail(new CodingEnvironmentUnavailableError({ message: "The sandbox is gone." }))
          : Effect.sync(() => {
              calls.push("sandbox");

              return lease;
            }),
    } as unknown as CodingWorkspace),
    Layer.succeed(HarnessSessions, {
      load: () =>
        Effect.sync(() => {
          calls.push("loadSession");

          return Option.fromNullable(row);
        }),
      create: (request: { readonly instructions: string; readonly toolSpecs: unknown }) =>
        Effect.sync(() => {
          calls.push("createRow");
          created.push(request);

          return sessionRow(null);
        }),
      saveResumeState: ({
        resumeState,
      }: {
        readonly resumeState: Option.Option<HarnessJsonObject>;
      }) =>
        Effect.sync(() => {
          calls.push("saveResumeState");
          saved.push(resumeState);
        }),
      issueRecallToken: (request: IssueHarnessRecallTokenOptions) =>
        Effect.sync(() => {
          calls.push("issueRecallToken");
          issued.push(request);
        }),
      revokeRecallToken: (conversationId: string) =>
        Effect.sync(() => {
          calls.push("revokeRecallToken");
          revoked.push(conversationId);
        }),
    } as unknown as HarnessSessions),
    Layer.succeed(HarnessSessionBackup, {
      restoreIfNeeded: () => Effect.sync(() => calls.push("restore")),
    } as unknown as HarnessSessionBackup),
    Layer.succeed(UserModelCredentialsProvider, {
      listAccounts: () => Effect.succeed([BOUND_ACCOUNT]),
      getCredentials: ({ accountId }: { readonly accountId: string }) =>
        Effect.sync(() => {
          calls.push(`credentials:${accountId}`);

          return Option.some({ accessToken: REAL_TOKEN, accountId: null });
        }),
    } as never),
    Layer.succeed(CodingEnvironmentVariables, {
      personalAvailable: () => Effect.succeed(false),
      effective: () =>
        Effect.sync(() => {
          calls.push("environment");

          return {
            names: Record.keys(values),
            personalIncluded: false,
            sensitiveEnvironment: values,
            sensitiveValues: Record.values(values),
            values,
          };
        }),
    } as unknown as CodingEnvironmentVariables),
    Layer.succeed(HarnessAdapters, {
      build: (request) =>
        Effect.sync(() => {
          calls.push("build");
          builds.push(request);

          return { harness, headers: {} };
        }),
    }),
    Layer.succeed(PrismaService, {
      memberAgentConversationCodingSandbox: {
        upsert: () => Effect.sync(() => calls.push("touchTurn")),
      },
      memberAgentConversationCodingRepository: {
        findMany: () =>
          Effect.sync(() => {
            calls.push("openedRepositories");

            return (options.repositoryIds ?? []).map((githubRepositoryId) => ({
              githubRepositoryId,
            }));
          }),
      },
    } as unknown as PrismaService),
    Layer.succeed(GithubCoding, {
      sandboxCredential: (request: MintRequest) =>
        Effect.sync(() => {
          calls.push("githubCredential");
          minted.push(request);

          return options.githubToken === null
            ? Option.none()
            : Option.some({
                accessToken: options.githubToken ?? GITHUB_TOKEN,
                expiresAt: new Date(0),
              });
        }),
    } as unknown as GithubCoding),
    HarnessBackupSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
    RedisTestLayer,
  );

  return {
    added,
    builds,
    calls,
    cleared,
    commands,
    created,
    environments,
    harnessSandbox,
    issued,
    layer,
    minted,
    revoked,
    saved,
    started,
  };
};

type Fixture = ReturnType<typeof fixture>;

const scheduledBackups = BackgroundJobsTest.pipe(
  Effect.flatMap((test) => test.getScheduledJobs),
  Effect.map((jobs) =>
    jobs.map(({ jobId, payload, idempotencyKey }) => ({ jobId, payload, idempotencyKey })),
  ),
);

const expectReleased = (test: Fixture) =>
  Effect.gen(function* () {
    expect(test.calls.slice(-4)).toStrictEqual([
      "detach",
      "saveResumeState",
      "clearTransformations",
      "revokeRecallToken",
    ]);
    expect(test.cleared).toStrictEqual([[]]);
    expect(test.revoked).toStrictEqual([OPTIONS.conversationId]);
    expect(yield* scheduledBackups).toStrictEqual([
      {
        jobId: "backup-harness-session",
        payload: { conversationId: OPTIONS.conversationId },
        idempotencyKey: `${OPTIONS.conversationId}-${OPTIONS.streamId}`,
      },
    ]);
  });

const DETACHED_WITHOUT_CONTINUATION = Option.some({
  type: "resume-session",
  harnessId: "claude-code",
  specificationVersion: "harness-v1",
  data: DETACHED_DATA,
});

describe("openHarnessTurn", () => {
  it.effect("opens everything a turn needs in the proven order", () => {
    const test = fixture();

    return Effect.gen(function* () {
      const opened = yield* Effect.scoped(
        openHarnessTurn(OPTIONS).pipe(Effect.map((turn) => ({ turn, calls: [...test.calls] }))),
      );

      expect(opened.calls).toStrictEqual([
        "flag",
        "sandbox",
        "clearCredentialRules",
        "ensurePorts",
        "loadSession",
        "createRow",
        "restore",
        `credentials:${BOUND_ACCOUNT.id}`,
        "environment",
        "harnessSession",
        "build",
        "reapBridges",
        "probePort",
        "createSession",
        "installedTransformations",
        "issueRecallToken",
        "addRequestTransformations",
        "openedRepositories",
        "githubCredential",
        "addRequestTransformations",
      ]);
      expect(test.created).toStrictEqual([
        {
          conversationId: OPTIONS.conversationId,
          instructions: OPTIONS.instructionsForNewSession,
          toolSpecs: TOOL_SPECS,
        },
      ]);
      expect(
        test.builds.map(({ kind, port, reasoningEffort }) => ({ kind, port, reasoningEffort })),
      ).toStrictEqual([{ kind: "claudeCode", port: 3198, reasoningEffort: "high" }]);
      expect(test.started).toStrictEqual([undefined]);
      expect(opened.turn.provider).toBe("AnthropicClaudeCode");
      expect(opened.turn.accountRowId).toStrictEqual(Option.some(BOUND_ACCOUNT.id));
      expect(opened.turn.row.harnessSessionId).toBe("harness-session-1");
      expect(opened.turn.session.sessionId).toBe("harness-session-1");
      expect(opened.turn.harnessSandbox).toBe(test.harnessSandbox);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("fails typed before any sandbox work when the rollout flag is off", () => {
    const test = fixture({ flagOn: false });

    return Effect.gen(function* () {
      const error = yield* Effect.flip(Effect.scoped(openHarnessTurn(OPTIONS)));

      expect(error).toBeInstanceOf(HarnessDisabledError);
      expect(test.calls).toStrictEqual(["flag"]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("reports an unavailable coding sandbox as a typed failure", () => {
    const test = fixture({ sandboxUnavailable: true });

    return Effect.gen(function* () {
      const error = yield* Effect.flip(Effect.scoped(openHarnessTurn(OPTIONS)));

      expect(error).toBeInstanceOf(HarnessSandboxUnavailableError);
      expect(test.calls).toStrictEqual(["flag"]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("stops before any credential work when an earlier rule cannot be cleared", () => {
    const test = fixture({ clearFails: true });

    return Effect.gen(function* () {
      const error = yield* Effect.flip(Effect.scoped(openHarnessTurn(OPTIONS)));

      expect(error).toBeInstanceOf(VercelSandboxOperationFailedError);
      expect(test.calls).toStrictEqual(["flag", "sandbox"]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect(
    "fails closed before any prompt when no credential transformation was installed",
    () => {
      const test = fixture({ installed: [] });

      return Effect.gen(function* () {
        const error = yield* Effect.flip(Effect.scoped(openHarnessTurn(OPTIONS)));

        expect(error).toBeInstanceOf(HarnessCredentialBrokerError);
        expect(test.issued).toStrictEqual([]);
        expect(test.added).toStrictEqual([]);
        yield* expectReleased(test);
      }).pipe(Effect.provide(test.layer));
    },
  );

  it.effect("forwards workspace variables except the ones that reroute authentication", () => {
    const rerouting = {
      AI_GATEWAY_API_KEY: "gateway-key",
      AI_GATEWAY_BASE_URL: "https://gateway.example",
      ANTHROPIC_API_KEY: "anthropic-key",
      ANTHROPIC_AUTH_TOKEN: "anthropic-token",
      ANTHROPIC_BASE_URL: "https://anthropic.example",
      ANTHROPIC_CUSTOM_HEADERS: "x-extra: 1",
      CLAUDE_CODE_OAUTH_TOKEN: "oauth-token",
      CODEX_API_KEY: "codex-key",
      OPENAI_BASE_URL: "https://openai.example",
      BRIDGE_CHANNEL_TOKEN: "bridge-token",
    };
    const test = fixture({
      values: { ...rerouting, DATABASE_URL: "postgres://secret-database", GREETING: "hello" },
    });

    return Effect.gen(function* () {
      yield* Effect.scoped(openHarnessTurn({ ...OPTIONS, kind: "codex" }));

      expect(test.environments).toStrictEqual([
        {
          DATABASE_URL: "postgres://secret-database",
          GREETING: "hello",
          CODEX_HOME: "/reintersect/.reintersect-harness/codex",
          ...SHELL_GIT_ENVIRONMENT,
          ...GITHUB_ENVIRONMENT,
          ...RECALL_ENVIRONMENT,
        },
      ]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("never lets a member variable replace the memory recall variables", () => {
    const test = fixture({
      values: {
        REINTERSECT_API_KEY: "member-api-key",
        REINTERSECT_API_URL: "https://elsewhere.example",
        REINTERSECT_AGENT_HOME: "/tmp/elsewhere",
        REINTERSECT_AGENT_RECALL_ONLY: "0",
        GREETING: "hello",
      },
    });

    return Effect.gen(function* () {
      yield* Effect.scoped(openHarnessTurn(OPTIONS));

      expect(test.environments).toStrictEqual([
        {
          GREETING: "hello",
          CLAUDE_CONFIG_DIR: "/reintersect/.reintersect-harness/claudeCode",
          ...SHELL_GIT_ENVIRONMENT,
          ...GITHUB_ENVIRONMENT,
          ...RECALL_ENVIRONMENT,
        },
      ]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("sets the Claude Code config directory for a Claude Code turn", () => {
    const test = fixture();

    return Effect.gen(function* () {
      yield* Effect.scoped(openHarnessTurn(OPTIONS));

      expect(test.environments).toStrictEqual([
        {
          DATABASE_URL: "postgres://secret-database",
          CLAUDE_CONFIG_DIR: "/reintersect/.reintersect-harness/claudeCode",
          ...SHELL_GIT_ENVIRONMENT,
          ...GITHUB_ENVIRONMENT,
          ...RECALL_ENVIRONMENT,
        },
      ]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("gives shell commits the turn's attribution unless the member set their own", () => {
    const test = fixture({ values: { GIT_AUTHOR_NAME: "Member Override" } });

    return Effect.gen(function* () {
      yield* Effect.scoped(openHarnessTurn(OPTIONS));

      expect(test.environments[0]).toMatchObject({
        GIT_AUTHOR_NAME: "Member Override",
        GIT_AUTHOR_EMAIL: SHELL_GIT_ENVIRONMENT.GIT_AUTHOR_EMAIL,
        GIT_CONFIG_COUNT: "1",
      });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("brokers a recall token for the member once the model credential is protected", () => {
    const test = fixture();

    return Effect.gen(function* () {
      yield* Effect.scoped(openHarnessTurn(OPTIONS));

      const [rules] = test.added;
      const [rule] = rules ?? [];
      const token = (rule?.transform.headers.authorization ?? "").replace(/^Bearer /u, "");

      expect(rules).toHaveLength(1);
      expect(rule?.match.headers).toStrictEqual([
        {
          key: { exact: "authorization" },
          value: { exact: `Bearer ${RECALL_ENVIRONMENT.REINTERSECT_API_KEY}` },
        },
      ]);
      expect(
        test.issued.map(({ conversationId, memberId }) => ({ conversationId, memberId })),
      ).toStrictEqual([
        { conversationId: OPTIONS.conversationId, memberId: OPTIONS.user.memberId },
      ]);
      expect(test.issued[0]?.tokenHash).toBe(agentRecallTokenHash(token));
      expect(Record.values(test.environments[0] ?? {})).not.toContain(token);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect(
    "brokers an app builder token on the developer API path only, and revokes it with the turn",
    () => {
      const test = fixture();

      return Effect.gen(function* () {
        appBuilder.enabled = true;

        const during = yield* Effect.scoped(
          openHarnessTurn(OPTIONS).pipe(
            Effect.zipRight(
              Effect.suspend(() => {
                const rule = test.added
                  .flat()
                  .find(({ match }) => JSON.stringify(match.path) === '{"startsWith":"/v0/apps"}');

                return readAppBuilderToken(
                  Redacted.make(
                    (rule?.transform.headers.authorization ?? "").replace(/^Bearer /u, ""),
                  ),
                ).pipe(Effect.map((grant) => ({ rule, grant })));
              }),
            ),
          ),
        ).pipe(Effect.ensuring(Effect.sync(() => (appBuilder.enabled = false))));
        const token = Redacted.make(
          (during.rule?.transform.headers.authorization ?? "").replace(/^Bearer /u, ""),
        );

        expect(test.environments[0]).toMatchObject({
          REINTERSECT_API_KEY: RECALL_ENVIRONMENT.REINTERSECT_API_KEY,
          REINTERSECT_BASE_URL: RECALL_ENVIRONMENT.REINTERSECT_API_URL,
        });
        expect(during.rule?.match.headers).toStrictEqual([
          {
            key: { exact: "authorization" },
            value: { exact: `Bearer ${RECALL_ENVIRONMENT.REINTERSECT_API_KEY}` },
          },
        ]);
        expect(Redacted.value(token)).toMatch(/^reibld_/u);
        expect(Record.values(test.environments[0] ?? {})).not.toContain(Redacted.value(token));
        expect(during.grant).toStrictEqual(
          Option.some({
            memberId: OPTIONS.user.memberId,
            userId: OPTIONS.user.userId,
            workspaceId: OPTIONS.user.orgId,
            conversationId: OPTIONS.conversationId,
          }),
        );
        expect(yield* readAppBuilderToken(token)).toStrictEqual(Option.none());
      }).pipe(Effect.provide(test.layer));
    },
  );

  it.effect(
    "gives the agent's shell a GitHub placeholder and swaps the real token in only on GitHub requests",
    () => {
      const test = fixture({ repositoryIds: ["101", "202"] });
      const basic = (token: string) =>
        `Basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`;

      return Effect.gen(function* () {
        yield* Effect.scoped(openHarnessTurn(OPTIONS));

        const [, rules = []] = test.added;

        expect(test.minted).toStrictEqual([
          { orgId: OPTIONS.user.orgId, repositoryIds: ["101", "202"] },
        ]);
        expect(
          rules.map(({ match, transform }) => ({
            host: match.host,
            from: match.headers?.[0]?.value,
            to: transform.headers.authorization,
          })),
        ).toStrictEqual([
          {
            host: "api.github.com",
            from: { exact: `token ${GITHUB_PLACEHOLDER}` },
            to: `token ${GITHUB_TOKEN}`,
          },
          {
            host: "api.github.com",
            from: { exact: `Bearer ${GITHUB_PLACEHOLDER}` },
            to: `Bearer ${GITHUB_TOKEN}`,
          },
          {
            host: "github.com",
            from: { exact: basic(GITHUB_PLACEHOLDER) },
            to: basic(GITHUB_TOKEN),
          },
        ]);
        expect(Record.values(test.environments[0] ?? {})).not.toContain(GITHUB_TOKEN);
      }).pipe(Effect.provide(test.layer));
    },
  );

  it.effect("leaves a GitHub token the member configured alone", () => {
    const test = fixture({ values: { GH_TOKEN: "member-github-token" } });

    return Effect.gen(function* () {
      yield* Effect.scoped(openHarnessTurn(OPTIONS));

      expect(test.environments[0]?.GH_TOKEN).toBe("member-github-token");
      expect(test.environments[0]).not.toHaveProperty("GITHUB_TOKEN");
      expect(test.minted).toStrictEqual([]);
      expect(test.added).toHaveLength(1);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("opens the turn without a GitHub rule when the workspace has no GitHub App", () => {
    const test = fixture({ githubToken: null });

    return Effect.gen(function* () {
      yield* Effect.scoped(openHarnessTurn(OPTIONS));

      expect(test.minted).toHaveLength(1);
      expect(test.added).toHaveLength(1);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("mints a fresh GitHub token well before the last one expires", () => {
    const test = fixture();

    return Effect.gen(function* () {
      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* openHarnessTurn(OPTIONS);
          yield* TestClock.adjust(Duration.minutes(25));
        }),
      );

      expect(test.minted.length).toBeGreaterThanOrEqual(2);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("never continues a stored turn and keeps the bridge while it is alive", () => {
    const test = fixture({ row: sessionRow(STORED_STATE), bridgeAlive: true });

    return Effect.gen(function* () {
      yield* Effect.scoped(openHarnessTurn(OPTIONS));

      expect(test.started).toStrictEqual([
        {
          type: "resume-session",
          harnessId: "claude-code",
          specificationVersion: "harness-v1",
          data: STORED_DATA,
        },
      ]);
      expect(test.commands).toStrictEqual([
        "pgrep -f '[.]harness-bootstrap/claude-code/[b]ridge[.]mjs'",
      ]);
      expect(test.calls.indexOf("probeBridge")).toBeLessThan(test.calls.indexOf("createSession"));
      expect(test.calls).not.toContain("reapBridges");
      expect(test.calls).not.toContain("probePort");
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("drops the bridge coordinates when the bridge is no longer running", () => {
    const test = fixture({ row: sessionRow(STORED_STATE), bridgeAlive: false });

    return Effect.gen(function* () {
      yield* Effect.scoped(openHarnessTurn(OPTIONS));

      expect(test.started).toStrictEqual([
        {
          type: "resume-session",
          harnessId: "claude-code",
          specificationVersion: "harness-v1",
          data: {
            claudeSessionId: "claude-1",
            sandboxCredentialEnvironment: { CLAUDE_CODE_OAUTH_TOKEN: STORED_PLACEHOLDER },
          },
        },
      ]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("kills a bridge orphaned by a killed worker before the first spawn", () => {
    const test = fixture({ staleBridges: 2 });

    return Effect.gen(function* () {
      yield* Effect.scoped(openHarnessTurn(OPTIONS));

      const reap = test.calls.indexOf("reapBridges");

      expect(test.calls.slice(reap, reap + 3)).toStrictEqual([
        "reapBridges",
        "probePort",
        "createSession",
      ]);
      expect(test.calls).not.toContain("probeBridge");
      expect(test.started).toStrictEqual([undefined]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("kills stale bridges before respawning when the stored bridge is gone", () => {
    const test = fixture({ row: sessionRow(STORED_STATE), bridgeAlive: false, staleBridges: 1 });

    return Effect.gen(function* () {
      yield* Effect.scoped(openHarnessTurn(OPTIONS));

      const probe = test.calls.indexOf("probeBridge");

      expect(test.calls.slice(probe, probe + 4)).toStrictEqual([
        "probeBridge",
        "reapBridges",
        "probePort",
        "createSession",
      ]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("collects secrets to redact without ever including the real token", () => {
    const test = fixture({ row: sessionRow(STORED_STATE), bridgeAlive: true });

    return Effect.gen(function* () {
      const secrets = yield* Effect.scoped(
        openHarnessTurn(OPTIONS).pipe(Effect.map((turn) => turn.secrets)),
      );

      expect([...secrets].sort()).toStrictEqual(
        [
          "postgres://secret-database",
          "bridge-token-1",
          STORED_PLACEHOLDER,
          NEW_PLACEHOLDER,
          RECALL_ENVIRONMENT.REINTERSECT_API_KEY,
          GITHUB_PLACEHOLDER,
        ].sort(),
      );
      expect(secrets).not.toContain(REAL_TOKEN);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("releases after a successful turn", () => {
    const test = fixture();

    return Effect.gen(function* () {
      yield* Effect.scoped(openHarnessTurn(OPTIONS));

      expect(test.saved).toStrictEqual([DETACHED_WITHOUT_CONTINUATION]);
      yield* expectReleased(test);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("releases after a failed turn", () => {
    const test = fixture();

    return Effect.gen(function* () {
      yield* Effect.flip(
        Effect.scoped(openHarnessTurn(OPTIONS).pipe(Effect.zipRight(Effect.fail("turn failed")))),
      );

      expect(test.saved).toStrictEqual([DETACHED_WITHOUT_CONTINUATION]);
      yield* expectReleased(test);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("releases after an interrupted turn", () => {
    const test = fixture();

    return Effect.gen(function* () {
      const opened = yield* Deferred.make<void>();
      const fiber = yield* openHarnessTurn(OPTIONS).pipe(
        Effect.zipRight(Deferred.succeed(opened, undefined)),
        Effect.zipRight(Effect.never),
        Effect.scoped,
        Effect.fork,
      );

      yield* Deferred.await(opened);
      yield* Fiber.interrupt(fiber);

      expect(test.saved).toStrictEqual([DETACHED_WITHOUT_CONTINUATION]);
      yield* expectReleased(test);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("keeps the previous state without its bridge when detach fails", () => {
    const test = fixture({ row: sessionRow(STORED_STATE), bridgeAlive: true, detachFails: true });

    return Effect.gen(function* () {
      yield* Effect.scoped(openHarnessTurn(OPTIONS));

      expect(test.saved).toStrictEqual([
        Option.some({
          type: "resume-session",
          harnessId: "claude-code",
          specificationVersion: "harness-v1",
          data: {
            claudeSessionId: "claude-1",
            sandboxCredentialEnvironment: { CLAUDE_CODE_OAUTH_TOKEN: STORED_PLACEHOLDER },
          },
        }),
      ]);
      yield* expectReleased(test);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("extends the sandbox and touches the coding turn every ten minutes", () => {
    const test = fixture();

    return Effect.gen(function* () {
      yield* openHarnessTurn(OPTIONS);

      expect(test.calls).not.toContain("extendTimeout");
      yield* TestClock.adjust(Duration.minutes(10));
      expect(test.calls).toContain("extendTimeout");
      expect(test.calls).toContain("touchTurn");
    }).pipe(Effect.scoped, Effect.provide(test.layer));
  });
});
