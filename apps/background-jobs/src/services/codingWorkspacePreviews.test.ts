import type {
  MemberAgentConversationCodingPreview,
  MemberAgentConversationCodingSandbox,
} from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  CurrentUser,
  VercelSandbox,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { ConfigProvider, Effect, Layer, Option, Ref, Schema } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { StartPreviewParameters } from "#ai/tools/coding/previewSchemas";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { CodingEnvironmentVariables } from "./codingEnvironmentVariables";
import { listPreviews, stopPreview } from "./codingPreviewRegistry";
import { startPreview } from "./codingWorkspacePreviews";
import { CodingWorkspaceSetup } from "./codingWorkspaceSetup";
import { type CodingSandboxLease, CodingSandboxLeaseCache } from "./codingWorkspaceTypes";
import { GithubCoding } from "./githubCoding";

interface FixtureOptions {
  readonly commandSession?: string;
  readonly commandRepositoryId?: string | null;
  readonly commandAvailable?: boolean;
  readonly sessionStartedAt?: number;
}

const fixture = (options: FixtureOptions = {}) =>
  Effect.gen(function* () {
    const stored = yield* Ref.make<MemberAgentConversationCodingPreview | null>(null);
    const invocations = yield* Ref.make<ReadonlyArray<string>>([]);
    const events = yield* Ref.make<ReadonlyArray<string>>([]);
    const sandboxUpdates = yield* Ref.make<ReadonlyArray<Record<string, unknown>>>([]);

    const sandbox = {
      id: "sandbox",
      conversationId: "conversation",
      runtimeSessionId: "session",
      state: "Running",
    } as MemberAgentConversationCodingSandbox;
    const repo = {
      id: "repository-row",
      githubRepositoryId: "github-repo",
      sandboxId: "sandbox",
      branchName: "reintersect/add-preview-feature",
      defaultBranch: "main",
    };
    const repositories = [
      repo,
      { ...repo, id: "other-repository-row", githubRepositoryId: "other-github-repo" },
    ];
    const wrapper = {
      runtimeSession: Effect.succeed({
        id: "session",
        status: "running",
        createdAt: new Date(options.sessionStartedAt ?? 0),
      }),
      domain: () => Effect.succeed("https://sandbox-provider.example"),
      extendTimeout: () => Effect.void,
      updatePorts: () => Effect.void,
      writeFile: () => Effect.void,
      executeCommand: ({ command }: { command: string }) =>
        Ref.update(invocations, (calls) => [...calls, command]).pipe(
          Effect.as({ exitCode: 0, stdout: "403", stderr: "", output: "403" }),
        ),
    } as unknown as VercelSandboxInstance;
    const leases = yield* Ref.make<ReadonlyMap<string, CodingSandboxLease>>(
      new Map([
        [
          "conversation",
          { row: sandbox, wrapper, githubCredential: () => Effect.succeed(Option.none()) },
        ],
      ]),
    );
    const withRepository = (preview: MemberAgentConversationCodingPreview) => ({
      ...preview,
      repository: repositories.find(({ id }) => id === preview.repositoryId) ?? null,
    });
    const layer = Layer.mergeAll(
      Layer.setConfigProvider(
        ConfigProvider.fromMap(
          new Map([
            ["PREVIEW_PROXY_ROOT", "test-stack.reintersect.local"],
            ["PREVIEW_PROXY_PUBLIC_PORT", "1355"],
          ]),
        ),
      ),
      Layer.succeed(PrismaService, {
        $transaction: (effect: Effect.Effect<unknown>) => effect,
        organization: {
          findUniqueOrThrow: () => Effect.succeed({ slug: "workspace", name: "Workspace" }),
        },
        memberAgentConversationCodingSandbox: {
          updateMany: ({ data }: { data: Record<string, unknown> }) =>
            Ref.update(sandboxUpdates, (values) => [...values, data]).pipe(Effect.as({ count: 1 })),
        },
        memberAgentConversationCodingSandboxSecret: {
          createMany: () => Effect.succeed({ count: 1 }),
          findUniqueOrThrow: () =>
            Effect.succeed({ ingressSecret: "test-private-gateway-credential" }),
        },
        memberAgentConversationCodingRepository: {
          findUnique: ({
            where,
          }: {
            where: { sandboxId_githubRepositoryId: { githubRepositoryId: string } };
          }) =>
            Effect.succeed(
              repositories.find(
                ({ githubRepositoryId }) =>
                  githubRepositoryId === where.sandboxId_githubRepositoryId.githubRepositoryId,
              ) ?? null,
            ),
          findUniqueOrThrow: ({ where }: { where: { id: string } }) =>
            Effect.succeed(repositories.find(({ id }) => id === where.id)),
        },
        memberAgentConversationCodingCommand: {
          findFirst: () =>
            Effect.succeed(
              options.commandAvailable === false
                ? null
                : {
                    id: "command",
                    repositoryId:
                      options.commandRepositoryId === undefined
                        ? repo.id
                        : options.commandRepositoryId,
                    sandboxId: sandbox.id,
                    vercelSessionId: options.commandSession ?? "session",
                    mode: "Background",
                    state: "Running",
                    sandbox,
                  },
            ),
        },
        memberAgentConversationCodingPreview: {
          upsert: ({ create }: { create: MemberAgentConversationCodingPreview }) =>
            Ref.modify(stored, (existing) => {
              const row = existing ?? {
                ...create,
                commandId: null,
                name: null,
                runtimeSessionId: null,
                createdAt: new Date(0),
                updatedAt: new Date(0),
              };
              return [withRepository(row), row];
            }),
          update: ({
            where,
            data,
          }: {
            where: Pick<MemberAgentConversationCodingPreview, "id">;
            data: Partial<MemberAgentConversationCodingPreview>;
          }) =>
            Ref.modify(stored, (existing) => {
              const updated =
                existing?.id === where.id
                  ? {
                      ...existing,
                      ...data,
                      updatedAt: new Date(existing.updatedAt.getTime() + 1),
                    }
                  : existing;
              return [updated, updated];
            }),
          updateMany: ({ data }: { data: Partial<MemberAgentConversationCodingPreview> }) =>
            Ref.update(stored, (existing) =>
              existing === null ? null : { ...existing, ...data },
            ).pipe(Effect.as({ count: 1 })),
          findUniqueOrThrow: () => Ref.get(stored),
          findFirst: ({ where }: { where: { id: string } }) =>
            Ref.get(stored).pipe(
              Effect.map((existing) =>
                existing?.id === where.id ? withRepository(existing) : null,
              ),
            ),
          findMany: () =>
            Ref.get(stored).pipe(
              Effect.map((existing) => (existing === null ? [] : [withRepository(existing)])),
            ),
        },
      } as unknown as PrismaService),
      Layer.succeed(CurrentUser, { orgId: "workspace", memberId: "member", userId: "user" }),
      Layer.succeed(CodingSandboxRuntime, {
        stopSandbox: () => Effect.void,
        stopCommand: () => Effect.void,
        sendCommandInput: () => Effect.void,
        inspectCommand: () => Effect.die("unused"),
      }),
      Layer.succeed(CodingConversationContext, { conversationId: "conversation" }),
      Layer.succeed(CodingSandboxLeaseCache, leases),
      Layer.succeed(VercelSandbox, {} as VercelSandbox),
      Layer.succeed(CodingEnvironmentVariables, {} as CodingEnvironmentVariables),
      Layer.succeed(CodingWorkspaceSetup, {} as CodingWorkspaceSetup),
      Layer.succeed(GithubCoding, {
        accessRepository: () => Effect.void,
      } as unknown as GithubCoding),
      Layer.succeed(AnalyticsService, {
        forSubject: () => ({
          capture: (event: string) => Ref.update(events, (values) => [...values, event]),
        }),
      } as unknown as AnalyticsService),
    );
    return { layer, stored, invocations, events, sandboxUpdates };
  });

const input = { repositoryId: "github-repo", port: 5173, protocol: "http" as const };
const sandboxInput = { port: 5173, protocol: "http" as const };

describe("coding preview tools", () => {
  it.scoped("reserves, activates, lists, and stops a sandbox app without IDs", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ commandRepositoryId: null });
      yield* Effect.gen(function* () {
        const options = yield* Schema.decodeUnknown(Schema.Struct(StartPreviewParameters))({
          port: 5173,
          repositoryId: undefined,
          commandId: undefined,
        });
        expect(options).not.toHaveProperty("repositoryId");
        expect(options).not.toHaveProperty("commandId");
        const reserved = yield* startPreview(options);
        expect(reserved.repositoryId).toBeUndefined();
        expect(reserved.url).toMatch(/^https:\/\/5173-sandbox-workspace-/u);
        expect((yield* Ref.get(test.stored))?.repositoryId).toBeNull();
        expect(yield* Ref.get(test.invocations)).toEqual([]);
        const activation = yield* Schema.decodeUnknown(Schema.Struct(StartPreviewParameters))({
          port: 5173,
          repositoryId: undefined,
          commandId: "command",
        });
        const active = yield* startPreview(activation);
        expect(active.status).toBe("active");
        expect(active.repositoryId).toBeUndefined();
        expect(active.url).toBe(reserved.url);
        expect((yield* listPreviews())[0]).toMatchObject({ status: "active", url: reserved.url });
        const stopped = yield* stopPreview(active.previewId);
        expect(stopped.status).toBe("stopped");
        expect(stopped.repositoryId).toBeUndefined();
        expect(stopped.url).toBe(reserved.url);
      }).pipe(Effect.provide(test.layer));
    }),
  );

  it.scoped.each([false, true])(
    "infers a command's repository and adopts an unbound reservation, stopped=%s, without changing its URL",
    (stopped) =>
      Effect.gen(function* () {
        const test = yield* fixture();
        yield* Effect.gen(function* () {
          const reserved = yield* startPreview(sandboxInput);
          if (stopped) yield* stopPreview(reserved.previewId);
          const active = yield* startPreview({ ...sandboxInput, commandId: "command" });
          expect(active.repositoryId).toBe("github-repo");
          expect(active.status).toBe("active");
          expect(active.url).toBe(reserved.url);
          expect((yield* Ref.get(test.stored))?.repositoryId).toBe("repository-row");
          expect((yield* listPreviews())[0]?.repositoryId).toBe("github-repo");
          expect(yield* startPreview(sandboxInput).pipe(Effect.flip)).toMatchObject({
            code: "PREVIEW_UNAVAILABLE",
          });
        }).pipe(Effect.provide(test.layer));
      }),
  );

  it.scoped.each([
    {
      fixture: {},
      input: { ...input, repositoryId: "other-github-repo", commandId: "command" },
      expected: { _tag: "CodingActionableError", code: "PREVIEW_UNAVAILABLE" },
    },
    {
      fixture: { commandRepositoryId: null },
      input: { ...sandboxInput, repositoryId: "tanstack-sqlite-todos", commandId: "command" },
      expected: { _tag: "CodingRepositoryNotOpenError" },
    },
  ])(
    "rejects an explicit repository that differs from the command or is not open %#",
    ({ fixture: options, input: parameters, expected }) =>
      Effect.gen(function* () {
        const test = yield* fixture(options);
        const error = yield* startPreview(parameters).pipe(Effect.provide(test.layer), Effect.flip);
        expect(error).toMatchObject(expected);
        expect(yield* Ref.get(test.stored)).toBeNull();
        expect(yield* Ref.get(test.invocations)).toEqual([]);
      }),
  );

  it.scoped.each([null, "other-repository-row"])(
    "prevents repository-owned preview takeover by command repository %s",
    (commandRepositoryId) =>
      Effect.gen(function* () {
        const test = yield* fixture({ commandRepositoryId });
        yield* Effect.gen(function* () {
          const reserved = yield* startPreview(input);
          const error = yield* startPreview({ ...sandboxInput, commandId: "command" }).pipe(
            Effect.flip,
          );
          expect(error).toMatchObject({ _tag: "CodingActionableError" });
          expect((yield* Ref.get(test.stored))?.repositoryId).toBe("repository-row");
          expect((yield* listPreviews())[0]?.url).toBe(reserved.url);
          expect(yield* Ref.get(test.invocations)).toEqual([]);
        }).pipe(Effect.provide(test.layer));
      }),
  );

  it.scoped(
    "reserves without commands, activates after readiness, and reuses its URL after unpublishing",
    () =>
      Effect.gen(function* () {
        const test = yield* fixture();
        yield* Effect.gen(function* () {
          const reserved = yield* startPreview(input);
          expect(reserved.status).toBe("waiting_for_server");
          expect(reserved.repositoryId).toBe("github-repo");
          expect(reserved.url).toMatch(
            /^https:\/\/5173-add-preview-feature-workspace-[a-z0-9]+\.test-stack\.reintersect\.local:1355$/u,
          );
          expect(yield* Ref.get(test.invocations)).toEqual([]);
          const active = yield* startPreview({ ...input, commandId: "command" });
          expect(active.status).toBe("active");
          expect(active.url).toBe(reserved.url);
          expect(JSON.stringify(active)).not.toContain("test-private-gateway-credential");
          expect((yield* Ref.get(test.invocations))[0]).toContain("curl");
          expect((yield* Ref.get(test.sandboxUpdates))[0]).toMatchObject({
            previewIdleUntil: new Date(1_800_000),
            previewMaxUntil: new Date(28_800_000),
          });
          const stopped = yield* stopPreview(active.previewId);
          expect(stopped.status).toBe("stopped");
          expect((yield* listPreviews())[0]?.url).toBe(reserved.url);
          const restarted = yield* startPreview({ ...input, commandId: "command" });
          expect(restarted.url).toBe(reserved.url);
          expect(yield* Ref.get(test.events)).toEqual([
            "agent_coding_preview_activated",
            "agent_coding_preview_unpublished",
            "agent_coding_preview_activated",
          ]);
        }).pipe(Effect.provide(test.layer));
      }),
  );

  it.scoped("rejects stale command generations before probing the listener", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ commandSession: "old-session" });
      const error = yield* startPreview({ ...input, commandId: "command" }).pipe(
        Effect.provide(test.layer),
        Effect.flip,
      );
      expect(error).toMatchObject({ _tag: "CodingActionableError" });
      expect(yield* Ref.get(test.invocations)).toEqual([]);
      expect(yield* Ref.get(test.sandboxUpdates)).toEqual([]);
    }),
  );

  it.scoped("does not extend a provider session after its eight-hour preview cap", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ sessionStartedAt: -28_800_000 });
      const error = yield* startPreview({ ...input, commandId: "command" }).pipe(
        Effect.provide(test.layer),
        Effect.flip,
      );
      expect(error).toMatchObject({ _tag: "CodingActionableError" });
      expect(yield* Ref.get(test.sandboxUpdates)).toEqual([]);
      expect((yield* Ref.get(test.stored))?.state).not.toBe("Active");
    }),
  );

  it.scoped("cannot attach a command excluded by personal-environment authorization", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ commandAvailable: false });
      const error = yield* startPreview({ ...input, commandId: "command" }).pipe(
        Effect.provide(test.layer),
        Effect.flip,
      );
      expect(error).toMatchObject({ _tag: "CodingCommandNotFoundError" });
      expect(yield* Ref.get(test.invocations)).toEqual([]);
    }),
  );
});
