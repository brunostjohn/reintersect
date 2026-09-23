import type { HttpServerRequest } from "@effect/platform";
import type { TerminalBridgeOptions } from "#terminal/types";
import { HttpClient, KeyValueStore, Socket } from "@effect/platform";
import { afterEach, beforeEach, describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  Drizzle,
  RedisClientService,
  VercelSandbox,
} from "@reintersect/effect/services";
import { PANEL_TAB_LIMIT } from "@reintersect/zero/mutations";
import {
  Array,
  Deferred,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Queue,
  Scope,
  TestClock,
} from "effect";
import { vi } from "vitest";
import { UnauthorizedError } from "#errors/index";
import { Paid } from "#middleware/paid/definition";
import { BetterAuth } from "#services/betterAuth";
import { TerminalRegistry } from "#terminal/registry";
import { TerminalRelay } from "#terminal/relay";

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  renew: vi.fn(),
  bridge: vi.fn(),
  findTab: vi.fn(),
}));

vi.mock("#services/betterAuth", async () => {
  const { Context } = await import("effect");

  return { BetterAuth: Context.GenericTag("test/BetterAuth") };
});
vi.mock("#middleware/auth/implementation", () => ({ AuthMiddlewareImpl: () => () => undefined }));
vi.mock("#middleware/org/implementation", async () => {
  const effect = await import("effect");

  return {
    makeOrgAndMemberCache: effect.Effect.succeed({}),
    OrgMiddlewareImpl: () => () => undefined,
  };
});
vi.mock("#middleware/paid/implementation", async () => {
  const effect = await import("effect");

  return {
    makePaidCache: effect.Effect.succeed({}),
    PaidMiddlewareImpl: () => (input: unknown) =>
      effect.Effect.suspend(() => mocks.authenticate(input)),
  };
});
vi.mock("#sandboxLeases/renew", () => ({ renewSandboxLease: mocks.renew }));
vi.mock("#terminal/bridge", () => ({ bridgeTerminal: mocks.bridge }));
vi.mock("@reintersect/background-jobs/services", () => ({
  SANDBOX_WORKSPACE_DIR: "/reintersect/sandbox",
}));

const DASHBOARD = "http://localhost:5173";
const rejectedOrigins: ReadonlyArray<Readonly<Record<string, string>>> = [
  {},
  { origin: "https://attacker.example" },
  { origin: "https://3000-app-team-abc123.previews.reintersect.com" },
];
const params = { conversationId: "conversation-1", tabId: "tab-1" };

const actor = new Paid({
  paid: true,
  org: { id: "org-1", name: "Reintersect" },
  member: {
    id: "member-1",
    role: "owner",
    userId: "user-1",
    organizationId: "org-1",
    createdAt: new Date(0),
  },
  session: { userId: "user-1", activeOrganizationId: "org-1" },
  user: { id: "user-1", email: "owner@example.com" },
});

const runningSandbox = {
  id: "sandbox-1",
  state: "Running",
  runtimeSessionId: "session-1",
  vercelSandboxName: "provider-sandbox-1",
  previewMaxUntil: new Date(8 * 60 * 60 * 1000),
  terminalIdleUntil: null,
  repositories: [],
};

const tabWith = (codingSandbox: typeof runningSandbox | null) => ({
  id: params.tabId,
  conversation: { id: params.conversationId, codingSandbox },
});

const layer = TerminalRelay.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(TerminalRegistry.Default),
  Layer.provide(
    Layer.mergeAll(
      Layer.succeed(BetterAuth, {} as never),
      Layer.succeed(Drizzle, {} as never),
      Layer.succeed(KeyValueStore.KeyValueStore, {} as never),
      Layer.succeed(RedisClientService, {} as never),
    ),
  ),
  Layer.merge(
    Layer.mergeAll(
      Layer.succeed(PrismaService, {
        memberAgentConversationPanelTab: {
          findFirst: (args: unknown) => Effect.sync(() => mocks.findTab(args)),
        },
      } as unknown as PrismaService),
      Layer.succeed(AnalyticsService, {} as never),
      Layer.succeed(HttpClient.HttpClient, {} as never),
      Layer.succeed(VercelSandbox, {} as never),
      Layer.succeed(Socket.WebSocketConstructor, {} as never),
    ),
  ),
);

const connection = Effect.fn(function* (
  headers: Readonly<Record<string, string>> = { origin: DASHBOARD },
) {
  const closes = yield* Queue.unbounded<Socket.CloseEvent>();
  const upgraded = vi.fn();
  const socket = Socket.Socket.of({
    [Socket.TypeId]: Socket.TypeId,
    runRaw: () => Effect.never,
    run: () => Effect.never,
    writer: Effect.succeed((chunk: string | Uint8Array | Socket.CloseEvent) =>
      Socket.isCloseEvent(chunk) ? Queue.offer(closes, chunk).pipe(Effect.asVoid) : Effect.void,
    ),
  });
  const request = {
    headers,
    upgrade: Effect.sync(() => {
      upgraded();
      return socket;
    }),
  } as unknown as HttpServerRequest.HttpServerRequest;

  return { closes, upgraded, request };
});

beforeEach(() => {
  vi.stubEnv("STACK_DASHBOARD_URL", DASHBOARD);
  mocks.authenticate.mockImplementation(() => Effect.succeed(actor));
  mocks.renew.mockImplementation(() => Effect.succeed(30 * 60 * 1000));
  mocks.bridge.mockImplementation(() => Effect.void);
  mocks.findTab.mockImplementation(() => tabWith(runningSandbox));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("terminal relay", () => {
  it.effect("rejects a missing or foreign origin before authenticating or upgrading", () =>
    Effect.gen(function* () {
      const relay = yield* TerminalRelay;

      const rejected = yield* Effect.forEach(rejectedOrigins, (headers) =>
        connection(headers).pipe(
          Effect.flatMap(({ request, upgraded }) =>
            relay.connect(request, params).pipe(
              Effect.flip,
              Effect.map((error) => ({ tag: error._tag, upgraded: upgraded.mock.calls.length })),
            ),
          ),
        ),
      );

      expect(rejected).toStrictEqual(
        Array.replicate({ tag: "TerminalOriginRejectedError", upgraded: 0 }, 3),
      );
      expect(mocks.authenticate).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer)),
  );

  it.effect("upgrades and closes with tabClosed after retrying a missing tab", () =>
    Effect.gen(function* () {
      const relay = yield* TerminalRelay;
      const { closes, request } = yield* connection();

      mocks.findTab.mockImplementation(() => null);

      const fiber = yield* relay.connect(request, params).pipe(Effect.asVoid, Effect.fork);

      yield* TestClock.adjust("10 seconds");
      yield* Fiber.join(fiber);

      expect(yield* Queue.take(closes)).toMatchObject({ code: 4005, reason: "tabClosed" });
      expect(mocks.findTab).toHaveBeenCalledTimes(4);
      expect(mocks.bridge).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer)),
  );

  it.effect("closes with sandboxNotRunning when the sandbox is missing or stopped", () =>
    Effect.gen(function* () {
      const relay = yield* TerminalRelay;

      const codes = yield* Effect.forEach(
        [null, { ...runningSandbox, state: "Stopped" }],
        (sandbox) =>
          Effect.gen(function* () {
            const { closes, request } = yield* connection();

            mocks.findTab.mockImplementation(() => tabWith(sandbox));
            yield* relay.connect(request, params).pipe(Effect.asVoid);

            return (yield* Queue.take(closes)).code;
          }),
      );

      expect(codes).toStrictEqual([4001, 4001]);
      expect(mocks.renew).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer)),
  );

  it.effect("leaves the live socket in place when the initial lease fails", () =>
    Effect.gen(function* () {
      const relay = yield* TerminalRelay;
      const registry = yield* TerminalRegistry;

      const live = yield* Scope.make();
      const { closes, request } = yield* connection();

      const superseded = yield* registry
        .admit({ ...params, memberId: actor.member.id, connectionId: "live" })
        .pipe(Scope.extend(live));

      mocks.renew.mockImplementation(() => Effect.succeed(null));
      yield* relay.connect(request, params).pipe(Effect.asVoid);

      expect(yield* Queue.take(closes)).toMatchObject({ code: 4001, reason: "sandboxNotRunning" });
      expect(yield* Deferred.isDone(superseded)).toBe(false);
      yield* Scope.close(live, Exit.void);
    }).pipe(Effect.provide(layer)),
  );

  it.effect("closes with capacity when the conversation already has the maximum sockets", () =>
    Effect.gen(function* () {
      const relay = yield* TerminalRelay;
      const registry = yield* TerminalRegistry;

      const open = yield* Scope.make();
      const { closes, request } = yield* connection();

      yield* Effect.forEach(Array.range(1, PANEL_TAB_LIMIT), (index) =>
        registry
          .admit({
            ...params,
            tabId: `other-${index}`,
            memberId: actor.member.id,
            connectionId: `other-${index}`,
          })
          .pipe(Scope.extend(open)),
      );
      yield* relay.connect(request, params).pipe(Effect.asVoid);

      expect(yield* Queue.take(closes)).toMatchObject({ code: 4008, reason: "capacity" });
      expect(mocks.bridge).not.toHaveBeenCalled();
      yield* Scope.close(open, Exit.void);
    }).pipe(Effect.provide(layer)),
  );

  it.effect("reauthenticates the session on every lease lookup", () =>
    Effect.gen(function* () {
      const relay = yield* TerminalRelay;
      const { request } = yield* connection();

      yield* relay.connect(request, params).pipe(Effect.asVoid);

      const [options] = mocks.bridge.mock.calls[0] as [
        TerminalBridgeOptions<{ readonly _tag: string }, never>,
      ];

      expect(Option.isSome(yield* options.lookup)).toBe(true);

      mocks.authenticate.mockImplementation(() =>
        Effect.fail(new UnauthorizedError({ message: "Session expired" })),
      );

      expect(yield* options.lookup).toStrictEqual(Option.none());
      expect(mocks.authenticate).toHaveBeenCalledTimes(3);
    }).pipe(Effect.provide(layer)),
  );
});
