import type { HarnessSandboxSession } from "@reintersect/effect/services";
import type { BuildHarnessToolsetOptions } from "./harnessTools";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option, Predicate, pipe, Ref, type Scope } from "effect";
import { vi } from "vitest";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { HOSTED_REPOSITORY_TOOL_NAMES } from "#ai/tools/hostedRepositories/index";
import {
  CONNECTED_CIRCLE_WITHHELD_TOOL_NAMES,
  FullReintersectToolkit,
  MEMORY_EXTRAS_TOOL_NAMES,
  MEMORY_TOOL_NAMES,
} from "#ai/tools/reintersectToolkit";
import { CODING_TOOL_NAMES } from "#exports/ai/codingToolNames";
import { CodingWorkspace } from "#services/codingWorkspace";
import {
  buildHarnessToolset,
  HARNESS_CLIENT_TOOL_NAMES,
  HARNESS_CODING_TOOL_NAMES,
  HARNESS_EXECUTE_TOOL_NAMES,
  HARNESS_KNOWLEDGE_TOOL_NAMES,
  HARNESS_PRIVATE_TOOL_NAMES,
} from "./harnessTools";

vi.mock("#ai/tools/integrations/flag", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return { integrationsEnabled: () => EffectRuntime.succeed(true) };
});

type Toolset = Effect.Effect.Success<ReturnType<typeof buildHarnessToolset>>;

interface AssembleOptions {
  readonly kind: BuildHarnessToolsetOptions["kind"];
  readonly purpose: BuildHarnessToolsetOptions["purpose"];
  readonly flags: boolean;
  readonly connectedCircle?: boolean;
  readonly pushRules?: Ref.Ref<Option.Option<HarnessSandboxSession>>;
  readonly frozenToolNames?: ReadonlyArray<string>;
  readonly hostedRepositories?: boolean;
}

const assemble = ({
  kind,
  purpose,
  flags,
  connectedCircle = false,
  pushRules = Ref.unsafeMake(Option.none<HarnessSandboxSession>()),
  frozenToolNames = [],
  hostedRepositories = false,
}: AssembleOptions) =>
  buildHarnessToolset({
    kind,
    purpose,
    conversationId: "conversation-1",
    user: { memberId: "member-1", orgId: "org-1", userId: "user-1" },
    turnContext: {
      memoryAvailable: flags,
      memoryExtrasAvailable: flags,
      privateConversation: flags,
    },
    memory: { connectedCircle } as never,
    coding: { conversationId: "conversation-1", pushRules },
    frozenToolNames,
    hostedRepositories,
  }) as Effect.Effect<Toolset, never, Scope.Scope>;

const namesOf = (tools: Toolset) => Object.keys(tools).sort();

const COMMIT_RESULT = {
  repository: "acme/widget",
  sha: "commit-sha",
  message: "fix(agent): keep output visible",
  author: { name: "Ada Lovelace", email: "ada@example.com" },
  committedAt: "2026-10-06T10:00:00Z",
  filesChanged: 0,
  additions: 0,
  deletions: 0,
  files: [],
  filesTruncated: false,
  hookOutputTruncated: false,
};

const ALLOWED_NAMES = [
  ...HARNESS_KNOWLEDGE_TOOL_NAMES,
  ...MEMORY_TOOL_NAMES,
  ...MEMORY_EXTRAS_TOOL_NAMES,
  ...HARNESS_PRIVATE_TOOL_NAMES,
  ...HARNESS_CODING_TOOL_NAMES,
  ...HARNESS_CLIENT_TOOL_NAMES.codex,
  ...HARNESS_EXECUTE_TOOL_NAMES,
];

const EXCLUDED_NAMES = pipe(
  [...Object.keys(FullReintersectToolkit.tools), ...CODING_TOOL_NAMES],
  Array.difference<string>(ALLOWED_NAMES),
);

describe("buildHarnessToolset", () => {
  it.scoped("gives Codex the multiChoice client tool and Claude Code only createConnection", () =>
    Effect.gen(function* () {
      const codex = yield* assemble({ kind: "codex", purpose: "chat", flags: true });
      const claudeCode = yield* assemble({ kind: "claudeCode", purpose: "chat", flags: true });

      expect(namesOf(codex)).toContain("multiChoice");
      expect(namesOf(codex)).toContain("createConnection");
      expect(namesOf(claudeCode)).not.toContain("multiChoice");
      expect(namesOf(claudeCode)).toContain("createConnection");
    }),
  );

  it.scoped("adds TaskComplete and TaskFailed only to execute conversations", () =>
    Effect.gen(function* () {
      const chat = yield* assemble({ kind: "claudeCode", purpose: "chat", flags: true });
      const execute = yield* assemble({ kind: "claudeCode", purpose: "execute", flags: true });

      for (const name of HARNESS_EXECUTE_TOOL_NAMES) {
        expect(namesOf(chat)).not.toContain(name);
        expect(namesOf(execute)).toContain(name);
      }
    }),
  );

  it.scoped("keeps memory, memory extras and recent activity behind the turn's flags", () =>
    Effect.gen(function* () {
      const off = yield* assemble({ kind: "codex", purpose: "chat", flags: false });
      const on = yield* assemble({ kind: "codex", purpose: "chat", flags: true });
      const gated = [
        ...MEMORY_TOOL_NAMES,
        ...MEMORY_EXTRAS_TOOL_NAMES,
        ...HARNESS_PRIVATE_TOOL_NAMES,
      ];

      for (const name of gated) {
        expect(namesOf(off)).not.toContain(name);
        expect(namesOf(on)).toContain(name);
      }
    }),
  );

  it.scoped("withholds memory writes in a circle shared with another workspace or Slack", () =>
    Effect.gen(function* () {
      const tools = yield* assemble({
        kind: "claudeCode",
        purpose: "chat",
        flags: true,
        connectedCircle: true,
      });

      for (const name of CONNECTED_CIRCLE_WITHHELD_TOOL_NAMES) {
        expect(namesOf(tools)).not.toContain(name);
      }
      expect(namesOf(tools)).toContain("SearchMemories");
    }),
  );

  it.scoped("offers every listed tool, which proves each name exists, plus connected apps", () =>
    Effect.gen(function* () {
      const tools = yield* assemble({ kind: "codex", purpose: "execute", flags: true });

      expect(namesOf(tools)).toStrictEqual(
        [
          ...ALLOWED_NAMES,
          "ExecuteConnectorTools",
          "GetConnectorToolSchemas",
          "SearchConnectorTools",
        ].sort(),
      );
      expect(HARNESS_CODING_TOOL_NAMES.slice(0, 11)).toStrictEqual([
        "ListRepositories",
        "OpenRepository",
        "CommitChanges",
        "SubmitDraftPullRequest",
        "CheckPullRequest",
        "DownloadAsset",
        "PublishFiles",
        "StartPreview",
        "ListPreviews",
        "ShowPreview",
        "StopPreview",
      ]);
    }),
  );

  it.scoped(
    "answers a frozen session's old MCP tool keys through the connected-tools executor",
    () =>
      Effect.gen(function* () {
        const tools = yield* assemble({
          kind: "claudeCode",
          purpose: "chat",
          flags: false,
          frozenToolNames: [
            "mcp_linear__list_issues",
            "ConnectorWorkbench",
            "SearchConnectorTools",
          ],
        });

        expect(namesOf(tools)).toContain("mcp_linear__list_issues");
        expect(namesOf(tools)).toContain("SearchConnectorTools");
        expect(namesOf(tools)).not.toContain("ConnectorWorkbench");
        expect(namesOf(tools)).not.toContain("ManageConnections");
      }),
  );

  it.scoped("offers the hosted repository tools only while the app builder is on", () =>
    Effect.gen(function* () {
      const off = yield* assemble({ kind: "claudeCode", purpose: "chat", flags: true });
      const on = yield* assemble({
        kind: "claudeCode",
        purpose: "chat",
        flags: true,
        hostedRepositories: true,
      });

      for (const name of HOSTED_REPOSITORY_TOOL_NAMES) {
        expect(namesOf(off)).not.toContain(name);
        expect(namesOf(on)).toContain(name);
        expect(HARNESS_CODING_TOOL_NAMES).not.toContain(name);
      }
    }),
  );

  it.scoped("lets every conversation hand files to the person with PublishFiles", () =>
    Effect.gen(function* () {
      const claudeCode = yield* assemble({ kind: "claudeCode", purpose: "chat", flags: false });
      const codex = yield* assemble({ kind: "codex", purpose: "execute", flags: true });

      expect(namesOf(claudeCode)).toContain("PublishFiles");
      expect(namesOf(codex)).toContain("PublishFiles");
    }),
  );

  it.scoped("never offers file, search, command, todo or component tools", () =>
    Effect.gen(function* () {
      const tools = yield* assemble({ kind: "codex", purpose: "execute", flags: true });

      expect(EXCLUDED_NAMES).toEqual(
        expect.arrayContaining([
          "SetTodos",
          "AddTodo",
          "MarkTodoDone",
          "UpdateTodoStatus",
          "GetComponentDetails",
          "ReadFile",
          "EditFile",
          "CreateFile",
          "DeleteFile",
          "ListFiles",
          "SearchFiles",
          "RunCommand",
          "StartCommand",
          "AwaitTasks",
          "GitDiff",
        ]),
      );
      for (const name of EXCLUDED_NAMES) expect(namesOf(tools)).not.toContain(name);
    }),
  );

  it.scoped("keeps OpenRepository and SubmitDraftPullRequest as streaming tools", () =>
    Effect.gen(function* () {
      const tools = yield* assemble({ kind: "claudeCode", purpose: "chat", flags: false });

      for (const name of ["OpenRepository", "SubmitDraftPullRequest"]) {
        const execute: unknown = tools[name]?.execute;
        const started = Predicate.isFunction(execute) ? execute({}, {}) : undefined;

        expect(Predicate.hasProperty(started, Symbol.asyncIterator)).toBe(true);
      }
    }),
  );

  it.scoped("hands coding tools the turn's sandbox session for pushes once the turn opens", () =>
    Effect.gen(function* () {
      const harnessSandbox = { session: {} } as unknown as HarnessSandboxSession;
      const pushRules = yield* Ref.make(Option.none<HarnessSandboxSession>());
      const seen: Array<Option.Option<HarnessSandboxSession>> = [];
      const workspace = {
        commit: () =>
          CodingConversationContext.pipe(
            Effect.flatMap((context) =>
              Option.match(Option.fromNullable(context.pushRules), {
                onNone: () => Effect.succeedNone,
                onSome: Ref.get,
              }),
            ),
            Effect.tap((shared) => Effect.sync(() => seen.push(shared))),
            Effect.as(COMMIT_RESULT),
          ),
      } as unknown as CodingWorkspace;
      const tools = yield* assemble({
        kind: "claudeCode",
        purpose: "chat",
        flags: false,
        pushRules,
      }).pipe(Effect.provideService(CodingWorkspace, workspace));
      const commit = () => {
        const execute: unknown = tools.CommitChanges?.execute;

        return Predicate.isFunction(execute)
          ? Effect.promise(() =>
              execute({ message: COMMIT_RESULT.message }, { toolCallId: "call-1", messages: [] }),
            )
          : Effect.die("CommitChanges has no execute function");
      };

      yield* commit();
      yield* Ref.set(pushRules, Option.some(harnessSandbox));
      yield* commit();

      expect(seen).toStrictEqual([Option.none(), Option.some(harnessSandbox)]);
    }),
  );
});
