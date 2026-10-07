import type { AgentUIMessage } from "#exports/ai/index";
import type { GithubPublishBranchOptions } from "./githubCodingGitData";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import {
  AnalyticsService,
  CurrentUser,
  VercelSandbox,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { S3TestLayer } from "@reintersect/effect/test";
import { ConfigProvider, Effect, Layer, Option, Redacted } from "effect";
import { vi } from "vitest";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { BOOT_SCRIPT_PATH, SANDBOX_IMAGE_MANIFEST } from "#services/codingSandboxImage";
import { CodingEnvironmentVariables } from "./codingEnvironmentVariables";
import { CodingWorkspaceCache } from "./codingWorkspaceCache";
import {
  WORKSPACE_CONFIGURATION_FILENAME,
  type WorkspaceConfiguration,
} from "./codingWorkspaceConfiguration";
import {
  submitWorkspaceConfigurationPullRequest,
  WORKSPACE_CONFIGURATION_APPROVAL_REPLY,
  workspaceConfigurationApprovalQuestion,
} from "./codingWorkspaceConfigurationPullRequest";
import { CodingWorkspaceSetup } from "./codingWorkspaceSetup";
import { GithubCoding } from "./githubCoding";

const ORGANIZATION_ID = "org-1";
const CONVERSATION_ID = "conversation-1";
const REPOSITORY_ID = "123";
const REPOSITORY = {
  repositoryId: REPOSITORY_ID,
  owner: "acme",
  name: "widget",
  fullName: "acme/widget",
  defaultBranch: "main",
  private: true,
};
const BASE_SHA = "base-sha";
const BRANCH_NAME = "reintersect/configure-agent-workspace";
const BOT_EMAIL = "123+reintersect-dev[bot]@users.noreply.github.com";
const CONFIGURATION: WorkspaceConfiguration = {
  version: 1,
  workspace: { init: ["pnpm install"] },
};
const APPROVAL_MESSAGE = {
  id: "assistant-approval",
  role: "assistant",
  parts: [
    {
      type: "tool-multiChoice",
      toolCallId: "approval-call",
      state: "output-available",
      input: { questions: [] },
      output: {
        answers: [
          {
            question: workspaceConfigurationApprovalQuestion(REPOSITORY.fullName),
            selected: "reply",
            reply: WORKSPACE_CONFIGURATION_APPROVAL_REPLY,
          },
        ],
      },
    },
  ],
} as unknown as AgentUIMessage;

const approvalRows = transcriptRows({
  conversationId: CONVERSATION_ID,
  parentEvent: { id: "approval-event", sortPath: "approval-event" },
  message: APPROVAL_MESSAGE,
  settled: true,
});
const STORED_APPROVAL_MESSAGE = {
  id: APPROVAL_MESSAGE.id,
  message: { ...APPROVAL_MESSAGE, parts: [] },
  segments: approvalRows.segments,
  items: approvalRows.items.map((item) => ({
    ...item,
    detail: approvalRows.details.find(({ itemId }) => itemId === item.id) ?? null,
  })),
};

const CONFIGURATION_DIFF = `diff --git a/${WORKSPACE_CONFIGURATION_FILENAME} b/${WORKSPACE_CONFIGURATION_FILENAME}
new file mode 100644
index 0000000..bbbbbbbb
--- /dev/null
+++ b/${WORKSPACE_CONFIGURATION_FILENAME}
@@ -0,0 +1 @@
+version = 1
`;
const CONFIGURATION_BASE64 = Buffer.from("version = 1\n").toString("base64");
const CONFIGURATION_COMMIT_LOG = `Ada Lovelace\u0000ada@example.com\u00002026-09-04T10:15:30Z\u0000Reintersect Agent\u0000${BOT_EMAIL}\u00002026-09-04T10:15:30Z\u0000chore(agent): configure workspace setup\n\nCo-authored-by: Reintersect Agent <${BOT_EMAIL}>\n`;

const SANDBOX_IMAGE = "registry.example.com/reintersect-sandbox:test";
const PROBE_STDOUT = `reintersect-boot image=test dbus=1 avahi=1 docker=1 immutable=1\n${Buffer.from(
  JSON.stringify(SANDBOX_IMAGE_MANIFEST),
).toString("base64")}`;

const commandOutput = (command: string) => {
  if (command.includes(BOOT_SCRIPT_PATH)) return PROBE_STDOUT;
  if (command.includes("git rev-parse HEAD")) return `${BASE_SHA}\n`;
  if (command.includes("git status --porcelain=v1")) {
    return `?? ${WORKSPACE_CONFIGURATION_FILENAME}\n`;
  }
  if (command.includes("git diff --no-ext-diff")) return CONFIGURATION_DIFF;
  if (command.includes("git diff-tree --name-only")) {
    return `${WORKSPACE_CONFIGURATION_FILENAME}\n`;
  }
  if (command.includes("git rev-list --reverse")) return "configuration-sha\n";
  if (command.includes("git log -1 --format=")) return CONFIGURATION_COMMIT_LOG;
  if (command.includes("git diff-tree --raw")) {
    return `:000000 100644 ${"a".repeat(40)} ${"b".repeat(40)} A\0${WORKSPACE_CONFIGURATION_FILENAME}\0`;
  }
  if (command.includes("git cat-file blob")) return `${CONFIGURATION_BASE64}\n`;

  return "";
};

interface CommandRequest {
  readonly command: string;
  readonly cwd?: string;
}

interface ConfigurationPullRequestRecord {
  readonly id: string;
  readonly sandboxId: string;
  readonly githubRepositoryId: string;
  readonly branchName: string;
  readonly baseSha: string;
  readonly publishedHeadSha: string | null;
  readonly pullRequestNumber: number | null;
  readonly pullRequestUrl: string | null;
  readonly pullRequestState: string | null;
  readonly configurationHash: string;
}

interface ConfigurationPullRequestCreateData {
  readonly sandboxId: string;
  readonly githubRepositoryId: string;
  readonly branchName: string;
  readonly baseSha: string;
  readonly configurationHash: string;
}

const makeFixture = (submissionStatus?: "created" | "updated" | "recreated") => {
  const commands: Array<string> = [];
  const commitCommands: Array<string> = [];
  const publishCalls: Array<GithubPublishBranchOptions> = [];
  const recordState: { current: ConfigurationPullRequestRecord | null } = { current: null };
  const inspectDefaultBranch = vi.fn(() =>
    Effect.succeed({
      repository: REPOSITORY,
      installationId: "installation-1",
      baseSha: BASE_SHA,
      configurationPresent: false,
    }),
  );
  const publishBranch = vi.fn((options: GithubPublishBranchOptions) =>
    Effect.sync(() => {
      publishCalls.push(options);

      return "published-sha";
    }),
  );
  const submitDraftPullRequest = vi.fn(
    (options: {
      readonly pullRequestNumber: number | null;
      readonly repository: typeof REPOSITORY;
      readonly branch: string;
      readonly title: string;
    }) =>
      Effect.succeed({
        status: submissionStatus ?? (options.pullRequestNumber === null ? "created" : "updated"),
        repository: options.repository.fullName,
        number: 42,
        title: options.title,
        url: "https://github.com/acme/widget/pull/42",
        draft: true,
        state: "open",
        branch: options.branch,
      }),
  );
  const executeCommand = vi.fn((request: CommandRequest) =>
    Effect.sync(() => {
      commands.push(request.command);
      if (request.command.includes(" commit -m ")) commitCommands.push(request.command);
      const stdout = commandOutput(request.command);

      return {
        commandId: `command-${commands.length}`,
        exitCode: 0,
        output: stdout,
        stderr: "",
        stdout,
      };
    }),
  );
  const sandbox = {
    id: "sandbox-instance",
    runtimeSession: Effect.succeed({
      id: "vercel-session-1",
      status: "running",
      createdAt: new Date(0),
      expiresAt: new Date(3_600_000),
    }),
    start: Effect.void,
    commitLease: Effect.void,
    extendTimeout: () => Effect.void,
    executeCommand,
    runCommand: () =>
      Effect.succeed({ commandId: "git", exitCode: 0, output: "", stderr: "", stdout: "" }),
    writeFile: () => Effect.void,
    deleteFile: () => Effect.void,
  } as unknown as VercelSandboxInstance;

  const configurationPullRequest = {
    findUnique: () => Effect.succeed(recordState.current),
    findMany: () => Effect.succeed([]),
    create: (query: { readonly data: ConfigurationPullRequestCreateData }) =>
      Effect.sync(() => {
        recordState.current = {
          id: "configuration-pr-1",
          publishedHeadSha: null,
          pullRequestNumber: null,
          pullRequestUrl: null,
          pullRequestState: null,
          ...query.data,
        };

        return recordState.current;
      }),
    update: (query: { readonly data: Partial<ConfigurationPullRequestRecord> }) =>
      Effect.sync(() => {
        const { current } = recordState;
        if (current === null) return null;

        recordState.current = { ...current, ...query.data };

        return recordState.current;
      }),
    deleteMany: () => Effect.succeed({ count: 0 }),
  };
  const memberAgentConversationFindFirst = vi.fn(
    (query: { readonly select?: { readonly memberId?: boolean } }) =>
      Effect.succeed(
        query.select?.memberId === true ? { memberId: "member-owner" } : { id: CONVERSATION_ID },
      ),
  );
  const memberFindMany = vi.fn(() =>
    Effect.succeed([
      {
        id: "member-owner",
        userId: "user-owner",
        user: { name: "Ada Lovelace", email: "ada@example.com" },
        integrationConnections: [],
      },
    ]),
  );
  const sandboxRow = {
    id: "sandbox-row",
    conversationId: CONVERSATION_ID,
    vercelSandboxName: "vercel-sandbox-1",
    state: "Running",
    runtimeSessionId: "vercel-session-1",
    lifecycleRevision: 1,
    leaseCommittedAt: new Date(0),
    imageRef: SANDBOX_IMAGE,
    lastTurnAt: new Date(0),
    expiresAt: new Date(0),
  };
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      $transaction: (effect: Effect.Effect<unknown>) => effect,
      $queryRawUnsafe: () => Effect.succeed(1),
      memberAgentConversation: { findFirst: memberAgentConversationFindFirst },
      memberAgentConversationUserMessage: {
        findFirst: () => Effect.succeed({ id: "user-message" }),
      },
      memberAgentConversationEvent: {
        findFirst: () => Effect.succeed({ assistantMessage: STORED_APPROVAL_MESSAGE }),
      },
      memberAgentConversationCodingSandboxSecret: {
        findUnique: () => Effect.succeed({ sandboxId: "sandbox-row" }),
      },
      memberAgentConversationCodingPreview: {
        findMany: () => Effect.succeed([]),
        updateMany: () => Effect.succeed({ count: 0 }),
      },
      memberAgentConversationCodingSandbox: {
        upsert: () => Effect.succeed(sandboxRow),
        findUniqueOrThrow: () => Effect.succeed(sandboxRow),
      },
      memberAgentConversationCodingConfigurationPullRequest: configurationPullRequest,
      member: { findMany: memberFindMany },
    } as never),
    Layer.setConfigProvider(
      ConfigProvider.fromMap(new Map([["CODING_SANDBOX_IMAGE", SANDBOX_IMAGE]])),
    ),
    Layer.succeed(VercelSandbox, { createSandbox: () => Effect.succeed(sandbox) } as never),
    Layer.succeed(CodingEnvironmentVariables, {
      personalAvailable: () => Effect.succeed(true),
    } as never),
    Layer.succeed(CodingWorkspaceSetup, {} as never),
    Layer.succeed(CodingWorkspaceCache, { networkPolicy: "allow-all" } as never),
    Layer.succeed(CurrentUser, {
      memberId: "member-owner",
      orgId: ORGANIZATION_ID,
      userId: "user-owner",
    }),
    Layer.succeed(CodingConversationContext, {
      conversationId: CONVERSATION_ID,
      triggeringUserMessageId: "user-message",
    }),
    Layer.succeed(GithubCoding, {
      agentIdentity: () => Effect.succeed({ name: "Reintersect Agent", email: BOT_EMAIL }),
      inspectDefaultBranch,
      selectConfigurationBranch: () => Effect.succeed(BRANCH_NAME),
      sandboxCredential: () => Effect.succeed(Option.none()),
      readCredential: () => Effect.succeed({ token: Redacted.make("ghs_read") }),
      revokeCredential: () => Effect.void,
      publishBranch,
      submitDraftPullRequest,
    } as never),
    CodingSandboxRuntime.Unavailable,
    Layer.succeed(AnalyticsService, {
      forSubject: () => ({
        capture: () => Effect.void,
        groupIdentify: () => Effect.void,
        identify: () => Effect.void,
      }),
    } as never),
    S3TestLayer,
  );

  return { commitCommands, inspectDefaultBranch, layer, publishCalls, recordState };
};

describe("submitWorkspaceConfigurationPullRequest", () => {
  it.effect("publishes a managed configuration commit with human and agent attribution", () => {
    const fixture = makeFixture();

    return Effect.gen(function* () {
      const result = yield* submitWorkspaceConfigurationPullRequest({
        repositoryId: REPOSITORY_ID,
        configuration: CONFIGURATION,
        title: "Configure workspace",
        description: "Adds repository workspace setup.",
      });

      expect(result.status).toBe("created");
      expect(fixture.commitCommands).toHaveLength(1);
      expect(fixture.commitCommands[0]).toContain("GIT_AUTHOR_NAME='Ada Lovelace'");
      expect(fixture.commitCommands[0]).toContain("GIT_AUTHOR_EMAIL='ada@example.com'");
      expect(fixture.commitCommands[0]).toContain("GIT_COMMITTER_NAME='Reintersect Agent'");
      expect(fixture.commitCommands[0]).toContain(
        `Co-authored-by: Reintersect Agent <${BOT_EMAIL}>`,
      );

      const commit = fixture.publishCalls[0]?.commits[0];
      expect(commit).toMatchObject({
        author: { name: "Ada Lovelace", email: "ada@example.com", date: "2026-09-04T10:15:30Z" },
        committer: {
          name: "Reintersect Agent",
          email: BOT_EMAIL,
          date: "2026-09-04T10:15:30Z",
        },
      });
      expect(commit?.message).toContain(`Co-authored-by: Reintersect Agent <${BOT_EMAIL}>`);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("reports a recreated pull request with one word", () => {
    const fixture = makeFixture("recreated");

    return Effect.gen(function* () {
      const result = yield* submitWorkspaceConfigurationPullRequest({
        repositoryId: REPOSITORY_ID,
        configuration: CONFIGURATION,
        title: "Configure workspace",
        description: "Adds repository workspace setup.",
      });

      expect(result.status).toBe("recreated");
      expect(result.pullRequest?.status).toBe("recreated");
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("reuses an unchanged published configuration without creating a local commit", () => {
    const fixture = makeFixture();

    return Effect.gen(function* () {
      const options = {
        repositoryId: REPOSITORY_ID,
        configuration: CONFIGURATION,
        title: "Configure workspace",
        description: "Adds repository workspace setup.",
      };
      yield* submitWorkspaceConfigurationPullRequest(options);
      const result = yield* submitWorkspaceConfigurationPullRequest(options);

      expect(result.status).toBe("updated");
      expect(fixture.commitCommands).toHaveLength(1);
      expect(fixture.publishCalls).toHaveLength(2);
      expect(fixture.publishCalls[0]?.commits).toHaveLength(1);
      expect(fixture.publishCalls[0]?.publishedHeadSha).toBeNull();
      expect(fixture.publishCalls[1]?.commits).toStrictEqual([]);
      expect(fixture.publishCalls[1]?.publishedHeadSha).toBe("published-sha");
      expect(fixture.recordState.current?.publishedHeadSha).toBe("published-sha");
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });
});
