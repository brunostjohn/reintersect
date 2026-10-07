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
  VercelSandboxOperationFailedError,
} from "@reintersect/effect/services";
import { ConfigProvider, Effect, Fiber, Layer, Option, Ref, Schema, TestClock } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { StartPreviewParameters } from "#ai/tools/coding/previewSchemas";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { SANDBOX_IMAGE_MANIFEST } from "#services/codingSandboxImage";
import { CodingEnvironmentVariables } from "./codingEnvironmentVariables";
import { PREVIEW_GATEWAY_SOCKET_PATH } from "./codingPreviewGateway";
import { listPreviews, showPreview, stopPreview } from "./codingPreviewRegistry";
import { startPreview } from "./codingWorkspacePreviews";
import { CodingWorkspaceSetup } from "./codingWorkspaceSetup";
import { type CodingSandboxLease, CodingSandboxLeaseCache } from "./codingWorkspaceTypes";
import { GithubCoding } from "./githubCoding";

interface CapturedEvent {
  readonly event: string;
  readonly properties: Record<string, unknown>;
}

interface FixtureOptions {
  readonly commandSession?: string;
  readonly commandRepositoryId?: string | null;
  readonly commandAvailable?: boolean;
  readonly commandPersonalEnvironment?: boolean;
  readonly otherCommandPersonalEnvironment?: boolean;
  readonly sessionStartedAt?: number;
  readonly openRepositoryIds?: ReadonlyArray<string>;
  readonly probeExitCodes?: Readonly<Record<number, number>>;
  readonly listening?: string;
  readonly warmOutcome?: WarmOutcome;
}

type PreviewRow = MemberAgentConversationCodingPreview;

type WarmOutcome = "accepted" | "refused" | "errored" | "stalled";

const WARM_URL = "http://gateway/warm";

const warmResults = {
  accepted: Effect.succeed({ exitCode: 0, stdout: '{"status":"started"}', stderr: "", output: "" }),
  refused: Effect.succeed({ exitCode: 7, stdout: "", stderr: "", output: "" }),
  errored: Effect.fail(
    new VercelSandboxOperationFailedError({ message: "failed", operation: "command.run" }),
  ),
  stalled: Effect.never,
} satisfies Record<WarmOutcome, Effect.Effect<unknown, unknown>>;

const definedFields = (data: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));

const stateMatches = (state: unknown, row: PreviewRow) => {
  if (state === undefined) return true;
  if (typeof state === "string") return row.state === state;

  return row.state !== (state as { readonly not: string }).not;
};

const fixture = (options: FixtureOptions = {}) =>
  Effect.gen(function* () {
    const rows = yield* Ref.make<ReadonlyMap<number, PreviewRow>>(new Map());
    const invocations = yield* Ref.make<ReadonlyArray<string>>([]);
    const events = yield* Ref.make<ReadonlyArray<CapturedEvent>>([]);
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
    const openRepositoryIds = options.openRepositoryIds ?? [repo.id];
    const openRepositories = repositories.filter(({ id }) => openRepositoryIds.includes(id));
    const baseCommand = {
      sandboxId: sandbox.id,
      vercelSessionId: options.commandSession ?? "session",
      mode: "Background",
      state: "Running",
      personalEnvironmentIncluded: options.commandPersonalEnvironment ?? false,
      sandbox,
    };
    const commands = [
      {
        ...baseCommand,
        id: "command",
        repositoryId:
          options.commandRepositoryId === undefined ? repo.id : options.commandRepositoryId,
      },
      {
        ...baseCommand,
        id: "other-command",
        repositoryId: "other-repository-row",
        personalEnvironmentIncluded:
          options.otherCommandPersonalEnvironment ?? baseCommand.personalEnvironmentIncluded,
      },
    ];
    const findCommand = (where: Record<string, unknown>) => {
      if (where.id === undefined) {
        const states = (where.state as { readonly in: ReadonlyArray<string> }).in;

        return (
          commands.find(
            (row) =>
              row.sandboxId === where.sandboxId &&
              states.includes(row.state) &&
              row.personalEnvironmentIncluded === where.personalEnvironmentIncluded,
          ) ?? null
        );
      }

      return options.commandAvailable === false
        ? null
        : (commands.find(({ id }) => id === where.id) ?? null);
    };
    const probeExits = yield* Ref.make<Readonly<Record<number, number>>>(
      options.probeExitCodes ?? {},
    );
    const commandResult = (command: string, exits: Readonly<Record<number, number>>) => {
      if (command.startsWith("ss -ltnH"))
        return { exitCode: 0, stdout: options.listening ?? "", stderr: "", output: "" };
      if (command.includes("--insecure")) {
        const port = Number.parseInt(/127\.0\.0\.1:(\d+)/u.exec(command)?.[1] ?? "", 10);

        return { exitCode: exits[port] ?? 0, stdout: "", stderr: "", output: "" };
      }

      return { exitCode: 0, stdout: "403", stderr: "", output: "403" };
    };
    const wrapper = {
      runtimeSession: Effect.succeed({
        id: "session",
        status: "running",
        createdAt: new Date(options.sessionStartedAt ?? 0),
      }),
      domain: () => Effect.succeed("https://sandbox-provider.example"),
      extendTimeout: () => Effect.void,
      ensurePorts: () => Effect.void,
      writeFile: () => Effect.void,
      executeCommand: ({ command }: { command: string }) =>
        Ref.update(invocations, (calls) => [...calls, command]).pipe(
          Effect.zipRight(Ref.get(probeExits)),
          Effect.flatMap((exits) =>
            command.endsWith(WARM_URL)
              ? warmResults[options.warmOutcome ?? "accepted"]
              : Effect.succeed(commandResult(command, exits)),
          ),
        ),
    } as unknown as VercelSandboxInstance;
    const leases = yield* Ref.make<ReadonlyMap<string, CodingSandboxLease>>(
      new Map([
        [
          "conversation",
          {
            row: sandbox,
            wrapper,
            image: SANDBOX_IMAGE_MANIFEST,
            githubCredential: () => Effect.succeed(Option.none()),
            shellGit: Effect.succeed({}),
          },
        ],
      ]),
    );
    const withRepository = (preview: PreviewRow) => ({
      ...preview,
      repository: repositories.find(({ id }) => id === preview.repositoryId) ?? null,
    });
    const byId = (current: ReadonlyMap<number, PreviewRow>, id: string) =>
      [...current.values()].find((row) => row.id === id);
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
          findMany: () => Effect.succeed(openRepositories),
          findUniqueOrThrow: ({ where }: { where: { id: string } }) =>
            Effect.succeed(repositories.find(({ id }) => id === where.id)),
        },
        memberAgentConversationCodingCommand: {
          findFirst: ({ where }: { where: Record<string, unknown> }) =>
            Effect.succeed(findCommand(where)),
        },
        memberAgentConversationCodingPreview: {
          upsert: ({
            where,
            create,
          }: {
            where: { sandboxId_port: { port: number } };
            create: PreviewRow;
          }) =>
            Ref.modify(rows, (current) => {
              const existing = current.get(where.sandboxId_port.port);

              if (existing !== undefined) return [existing, current];

              const row = {
                ...create,
                commandId: null,
                name: create.name ?? null,
                runtimeSessionId: null,
                personalEnvironmentIncluded: create.personalEnvironmentIncluded,
                createdAt: new Date(current.size),
                updatedAt: new Date(current.size),
              };

              return [row, new Map(current).set(row.port, row)];
            }),
          update: ({
            where,
            data,
          }: {
            where: Pick<PreviewRow, "id">;
            data: Record<string, unknown>;
          }) =>
            Ref.modify(rows, (current) => {
              const existing = byId(current, where.id);

              if (existing === undefined) return [existing, current];

              const updated = {
                ...existing,
                ...definedFields(data),
                updatedAt: new Date(existing.updatedAt.getTime() + 1),
              } as PreviewRow;

              return [updated, new Map(current).set(updated.port, updated)];
            }),
          updateMany: ({
            where,
            data,
          }: {
            where: { id: string; state?: unknown };
            data: Record<string, unknown>;
          }) =>
            Ref.modify(rows, (current) => {
              const existing = byId(current, where.id);

              if (existing === undefined || !stateMatches(where.state, existing))
                return [{ count: 0 }, current];

              const updated = { ...existing, ...definedFields(data) } as PreviewRow;

              return [{ count: 1 }, new Map(current).set(updated.port, updated)];
            }),
          findFirst: ({ where }: { where: { id: string } }) =>
            Ref.get(rows).pipe(
              Effect.map((current) => {
                const found = byId(current, where.id);

                return found === undefined ? null : withRepository(found);
              }),
            ),
          findMany: () =>
            Ref.get(rows).pipe(Effect.map((current) => [...current.values()].map(withRepository))),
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
          capture: (event: string, properties: Record<string, unknown>) =>
            Ref.update(events, (values) => [...values, { event, properties }]),
        }),
      } as unknown as AnalyticsService),
    );

    return { layer, rows, invocations, events, probeExits, sandboxUpdates };
  });

const input = { ports: [{ port: 5173, protocol: "http" as const }] };

const publishing = (options: Parameters<typeof startPreview>[0]) =>
  Effect.gen(function* () {
    const running = yield* Effect.fork(startPreview(options));

    yield* Effect.repeatN(TestClock.adjust("1 second"), 24);

    return yield* Fiber.join(running);
  });

const eventNames = (events: Ref.Ref<ReadonlyArray<CapturedEvent>>) =>
  Ref.get(events).pipe(Effect.map((values) => values.map(({ event }) => event)));

const warmCommands = (invocations: Ref.Ref<ReadonlyArray<string>>) =>
  Ref.get(invocations).pipe(
    Effect.map((calls) => calls.filter((command) => command.endsWith(WARM_URL))),
  );

const warmCommand = (port: number, url = "") =>
  `curl --silent --show-error --max-time 2 --unix-socket '${PREVIEW_GATEWAY_SOCKET_PATH}' -X POST -H 'content-type: application/json' --data '{"port":${port},"protocol":"http","host":"${url.slice("https://".length)}"}' ${WARM_URL}`;

describe("coding preview tools", () => {
  it.scoped("publishes, lists, and stops a sandbox app without any command", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ openRepositoryIds: [] });
      yield* Effect.gen(function* () {
        const options = yield* Schema.decodeUnknown(Schema.Struct(StartPreviewParameters))({
          ports: [{ port: 5173 }],
        });
        expect(options).not.toHaveProperty("commandId");
        const [published] = yield* startPreview(options);
        expect(published?.status).toBe("active");
        expect(published?.repositoryId).toBeUndefined();
        expect(published?.commandId).toBeUndefined();
        expect(published?.url).toMatch(/^https:\/\/5173-sandbox-workspace-/u);
        expect((yield* listPreviews())[0]).toMatchObject({
          status: "active",
          url: published?.url,
        });
        const stopped = yield* stopPreview(published?.previewId ?? "");
        expect(stopped.status).toBe("stopped");
        expect(stopped.url).toBe(published?.url);
        expect(yield* eventNames(test.events)).toEqual([
          "agent_coding_preview_activated",
          "agent_coding_preview_unpublished",
        ]);
      }).pipe(Effect.provide(test.layer));
    }),
  );

  it.scoped("shows a published preview at a path without probing it or recording an event", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ openRepositoryIds: [] });
      yield* Effect.gen(function* () {
        const [published] = yield* startPreview(input);
        const previewId = published?.previewId ?? "";
        const invocations = (yield* Ref.get(test.invocations)).length;

        expect(yield* showPreview({ previewId, path: "/checkout?step=2" })).toMatchObject({
          previewId,
          url: published?.url,
          status: "active",
          path: "/checkout?step=2",
        });
        expect((yield* showPreview({ previewId })).path).toBe("/");
        expect(yield* showPreview({ previewId: "missing" }).pipe(Effect.flip)).toMatchObject({
          _tag: "CodingActionableError",
          code: "PREVIEW_NOT_FOUND",
        });
        expect((yield* Ref.get(test.invocations)).length).toBe(invocations);
        expect(yield* eventNames(test.events)).toEqual(["agent_coding_preview_activated"]);
      }).pipe(Effect.provide(test.layer));
    }),
  );

  it.scoped("labels a preview with the attributed command's repository and privacy", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ commandPersonalEnvironment: true, openRepositoryIds: [] });
      yield* Effect.gen(function* () {
        const [published] = yield* startPreview({ ...input, commandId: "command" });
        expect(published).toMatchObject({
          status: "active",
          repositoryId: "github-repo",
          commandId: "command",
        });
        expect(published?.url).toMatch(
          /^https:\/\/5173-add-preview-feature-workspace-[a-z0-9]+\.test-stack\.reintersect\.local:1355$/u,
        );
        expect(JSON.stringify(published)).not.toContain("test-private-gateway-credential");
        const stored = (yield* Ref.get(test.rows)).get(5173);
        expect(stored).toMatchObject({
          repositoryId: "repository-row",
          commandId: "command",
          personalEnvironmentIncluded: true,
          runtimeSessionId: "session",
        });
        expect((yield* Ref.get(test.sandboxUpdates))[0]).toMatchObject({
          previewIdleUntil: new Date(1_800_000),
          previewMaxUntil: new Date(28_800_000),
        });
      }).pipe(Effect.provide(test.layer));
    }),
  );

  it.scoped("marks an unattributed preview personal while such a command runs", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ commandPersonalEnvironment: true });
      yield* Effect.gen(function* () {
        yield* startPreview(input);

        expect((yield* Ref.get(test.rows)).get(5173)).toMatchObject({
          commandId: null,
          personalEnvironmentIncluded: true,
        });
      }).pipe(Effect.provide(test.layer));
    }),
  );

  it.scoped("keeps an unattributed preview shared when no command carries personal access", () =>
    Effect.gen(function* () {
      const test = yield* fixture();
      yield* Effect.gen(function* () {
        yield* startPreview(input);

        expect((yield* Ref.get(test.rows)).get(5173)).toMatchObject({
          commandId: null,
          personalEnvironmentIncluded: false,
        });
      }).pipe(Effect.provide(test.layer));
    }),
  );

  it.scoped("trusts the attributed command's privacy over another personal command", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ otherCommandPersonalEnvironment: true });
      yield* Effect.gen(function* () {
        yield* startPreview({ ...input, commandId: "command" });

        expect((yield* Ref.get(test.rows)).get(5173)).toMatchObject({
          commandId: "command",
          personalEnvironmentIncluded: false,
        });
      }).pipe(Effect.provide(test.layer));
    }),
  );

  it.scoped("keeps the URL and command attribution when the same port is published again", () =>
    Effect.gen(function* () {
      const test = yield* fixture();
      yield* Effect.gen(function* () {
        const [first] = yield* startPreview({ ...input, commandId: "command" });
        const stopped = yield* stopPreview(first?.previewId ?? "");
        expect(stopped.status).toBe("stopped");
        const [republished] = yield* startPreview(input);

        expect(republished?.url).toBe(first?.url);
        expect(republished?.commandId).toBe("command");
        expect(republished?.status).toBe("active");
        expect((yield* Ref.get(test.rows)).get(5173)?.commandId).toBe("command");
        expect(yield* eventNames(test.events)).toEqual([
          "agent_coding_preview_activated",
          "agent_coding_preview_unpublished",
          "agent_coding_preview_activated",
        ]);
      }).pipe(Effect.provide(test.layer));
    }),
  );

  it.scoped("records the published port on every preview outcome", () =>
    Effect.gen(function* () {
      const test = yield* fixture();
      yield* Effect.gen(function* () {
        yield* startPreview(input);

        expect((yield* Ref.get(test.events))[0]).toMatchObject({
          event: "agent_coding_preview_activated",
          properties: {
            conversation_id: "conversation",
            port: 5173,
            protocol: "http",
            repository_id: "repository-row",
          },
        });
      }).pipe(Effect.provide(test.layer));
    }),
  );

  it.scoped("prevents repository-owned preview takeover by another repository's command", () =>
    Effect.gen(function* () {
      const test = yield* fixture();
      yield* Effect.gen(function* () {
        const [active] = yield* startPreview({ ...input, commandId: "command" });
        const probes = yield* Ref.get(test.invocations);
        const error = yield* startPreview({ ...input, commandId: "other-command" }).pipe(
          Effect.flip,
        );

        expect(error).toMatchObject({ _tag: "CodingActionableError", code: "PREVIEW_UNAVAILABLE" });
        expect(yield* Ref.get(test.invocations)).toEqual(probes);
        expect((yield* Ref.get(test.rows)).get(5173)?.repositoryId).toBe("repository-row");
        expect((yield* listPreviews())[0]?.url).toBe(active?.url);
      }).pipe(Effect.provide(test.layer));
    }),
  );

  it.scoped("publishes several ports in one call and leases the sandbox once", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ probeExitCodes: { 3001: 7 } });
      yield* Effect.gen(function* () {
        const previews = yield* publishing({
          ports: [
            { port: 3000, protocol: "http" as const, name: "web" },
            { port: 3001, protocol: "http" as const },
          ],
        });

        expect(previews).toHaveLength(2);
        expect(previews[0]).toMatchObject({ port: 3000, status: "active", name: "web" });
        expect(previews[0]?.reason).toBeUndefined();
        expect(previews[1]).toMatchObject({
          port: 3001,
          status: "waiting_for_server",
          reason: "connection_refused",
        });
        expect(yield* eventNames(test.events)).toEqual(["agent_coding_preview_activated"]);
        expect(yield* Ref.get(test.sandboxUpdates)).toHaveLength(1);
      }).pipe(Effect.provide(test.layer));
    }),
  );

  it.scoped("asks the preview gateway to warm every active port and skips waiting ones", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ probeExitCodes: { 3002: 7 } });
      yield* Effect.gen(function* () {
        const [web, api, waiting] = yield* publishing({
          ports: [
            { port: 3000, protocol: "http" as const },
            { port: 3001, protocol: "http" as const },
            { port: 3002, protocol: "http" as const },
          ],
        });
        const warms = yield* warmCommands(test.invocations);

        expect(waiting).toMatchObject({ port: 3002, status: "waiting_for_server" });
        expect(web?.url).toMatch(
          /^https:\/\/3000-[a-z0-9-]+\.test-stack\.reintersect\.local:1355$/u,
        );
        expect(warms).toHaveLength(2);
        expect(warms).toEqual(
          expect.arrayContaining([warmCommand(3000, web?.url), warmCommand(3001, api?.url)]),
        );
      }).pipe(Effect.provide(test.layer));
    }),
  );

  it.scoped.each(["refused", "errored", "stalled"] as const)(
    "returns the same published previews when the warmup request is %s",
    (warmOutcome) =>
      Effect.gen(function* () {
        const test = yield* fixture({ warmOutcome });
        yield* Effect.gen(function* () {
          const previews = yield* publishing(input);

          expect(previews).toEqual([expect.objectContaining({ port: 5173, status: "active" })]);
          expect(previews[0]?.reason).toBeUndefined();
          expect(previews).toEqual(yield* listPreviews());
          expect(yield* warmCommands(test.invocations)).toEqual([
            warmCommand(5173, previews[0]?.url),
          ]);
          expect(yield* eventNames(test.events)).toEqual(["agent_coding_preview_activated"]);
        }).pipe(Effect.provide(test.layer));
      }),
  );

  it.scoped("reports a protocol mismatch without retrying or activating", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ probeExitCodes: { 5173: 35 } });
      yield* Effect.gen(function* () {
        const [waiting] = yield* startPreview(input);

        expect(waiting).toMatchObject({ status: "waiting_for_server", reason: "tls_failed" });
        expect(yield* Ref.get(test.sandboxUpdates)).toEqual([]);
        expect(yield* eventNames(test.events)).toEqual([]);
      }).pipe(Effect.provide(test.layer));
    }),
  );

  it.scoped("publishes every listening port when no ports are given", () =>
    Effect.gen(function* () {
      const test = yield* fixture({
        listening: "LISTEN 0 511 127.0.0.1:4321 0.0.0.0:*\nLISTEN 0 511 [::]:3199 [::]:*\n",
      });
      yield* Effect.gen(function* () {
        const previews = yield* startPreview({});

        expect(previews).toHaveLength(1);
        expect(previews[0]).toMatchObject({ port: 4321, protocol: "http", status: "active" });
        expect((yield* Ref.get(test.invocations))[0]).toContain("ss -ltnH");
      }).pipe(Effect.provide(test.layer));
    }),
  );

  it.scoped("asks the agent to wait when nothing is listening", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ listening: "" });
      const error = yield* startPreview({}).pipe(Effect.provide(test.layer), Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "PREVIEW_UNAVAILABLE",
        message: "No app is listening on a publishable port yet.",
      });
    }),
  );

  it.scoped("ignores a command from an earlier runtime session for attribution", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ commandSession: "old-session" });
      yield* Effect.gen(function* () {
        const [published] = yield* startPreview({ ...input, commandId: "command" });

        expect(published?.status).toBe("active");
        expect(published?.commandId).toBeUndefined();
        expect((yield* Ref.get(test.rows)).get(5173)?.commandId).toBeNull();
        expect(yield* Ref.get(test.sandboxUpdates)).toHaveLength(1);
      }).pipe(Effect.provide(test.layer));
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
      expect((yield* Ref.get(test.rows)).get(5173)?.state).not.toBe("Active");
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

  it.scoped("downgrades a listed preview that stopped answering without a new event", () =>
    Effect.gen(function* () {
      const test = yield* fixture();
      yield* Effect.gen(function* () {
        expect((yield* startPreview(input))[0]?.status).toBe("active");
        yield* Ref.set(test.probeExits, { 5173: 7 });

        const listed = yield* listPreviews();

        expect(listed[0]).toMatchObject({
          status: "waiting_for_server",
          reason: "connection_refused",
        });
        expect((yield* Ref.get(test.rows)).get(5173)?.state).toBe("WaitingForServer");
        expect(yield* eventNames(test.events)).toEqual(["agent_coding_preview_activated"]);
      }).pipe(Effect.provide(test.layer));
    }),
  );
});
