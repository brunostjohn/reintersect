import type { TerminalTabRecord } from "#terminal/types";
import { HttpClient, HttpClientResponse, Socket } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaConnectionError, PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  VercelSandbox,
  VercelSandboxNotFoundError,
} from "@reintersect/effect/services";
import {
  Deferred,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Queue,
  Redacted,
  Ref,
  Stream,
  TestClock,
} from "effect";
import { Paid } from "#middleware/paid/definition";
import { bridgeTerminal } from "#terminal/bridge";

type Frame = string | Uint8Array;

const PING = JSON.stringify({ type: "ping" });
const START = JSON.stringify({ type: "start", cols: 120, rows: 40 });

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

const target = {
  conversationId: "conversation-1",
  tabId: "tab-1",
  connectionId: "connection-1",
  sandboxId: "sandbox-1",
  sandboxName: "provider-sandbox-1",
  runtimeSessionId: "session-1",
  cwd: "/reintersect/sandbox/app",
};

class FakeUpstream extends EventTarget {
  readyState = 0;
  closedWith: number | undefined;

  constructor(
    readonly url: string,
    private readonly sent: Queue.Queue<Frame>,
  ) {
    super();
    setTimeout(() => {
      this.readyState = 1;
      this.dispatchEvent(new Event("open"));
    }, 0);
  }

  send(data: Frame) {
    this.sent.unsafeOffer(data);
  }

  close(code = 1000) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.closedWith = code;
    this.dispatchEvent(Object.assign(new Event("close"), { code, reason: "" }));
  }

  emit(data: Frame) {
    this.dispatchEvent(new MessageEvent("message", { data }));
  }
}

interface HarnessOptions {
  readonly lookup?: Effect.Effect<Option.Option<TerminalTabRecord>, { readonly _tag: string }>;
  readonly renew?: Effect.Effect<{ readonly count: number }, PrismaConnectionError>;
  readonly missingSandbox?: boolean;
}

const harness = Effect.fn(function* (options: HarnessOptions = {}) {
  const incoming = yield* Queue.unbounded<Frame>();
  const outgoing = yield* Queue.unbounded<Frame | Socket.CloseEvent>();
  const upstreamSent = yield* Queue.unbounded<Frame>();
  const upstream = yield* Deferred.make<FakeUpstream>();
  const captured = yield* Deferred.make<unknown>();
  const superseded = yield* Deferred.make<void>();

  const runRaw: Socket.Socket["runRaw"] = (handler) =>
    Stream.fromQueue(incoming).pipe(
      Stream.runForEach((data) => {
        const result = handler(data);

        return Effect.isEffect(result) ? Effect.asVoid(result) : Effect.void;
      }),
    );
  const socket = Socket.Socket.of({
    [Socket.TypeId]: Socket.TypeId,
    runRaw,
    run: (handler) =>
      runRaw((data) => handler(typeof data === "string" ? new TextEncoder().encode(data) : data)),
    writer: Effect.succeed((chunk: Frame | Socket.CloseEvent) =>
      Queue.offer(outgoing, chunk).pipe(Effect.asVoid),
    ),
  });

  const layer = Layer.mergeAll(
    Layer.succeed(Socket.WebSocketConstructor, (url: string) => {
      const ws = new FakeUpstream(url, upstreamSent);

      Deferred.unsafeDone(upstream, Exit.succeed(ws));
      return ws as unknown as globalThis.WebSocket;
    }),
    Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.make((request) =>
        Effect.succeed(HttpClientResponse.fromWeb(request, new Response("ok"))),
      ),
    ),
    Layer.succeed(VercelSandbox, {
      getSandboxWithoutResume: () =>
        options.missingSandbox
          ? Effect.fail(
              new VercelSandboxNotFoundError({ message: "Gone", operation: "sandbox.get" }),
            )
          : Effect.succeed({
              openInteractive: Effect.succeed({
                url: "wss://pty.example.test/ws",
                token: Redacted.make("secret"),
              }),
            }),
    } as unknown as VercelSandbox),
    Layer.succeed(AnalyticsService, {
      sessionFromAuth: () => ({
        capture: (event: string, properties: unknown) =>
          Deferred.succeed(captured, { event, properties }),
      }),
    } as unknown as AnalyticsService),
    Layer.succeed(PrismaService, {
      memberAgentConversationCodingSandbox: {
        updateMany: () => options.renew ?? Effect.succeed({ count: 1 }),
      },
    } as unknown as PrismaService),
  );

  const fiber = yield* bridgeTerminal({
    socket,
    actor,
    target,
    superseded,
    lookup: options.lookup ?? Effect.succeedNone,
  }).pipe(Effect.scoped, Effect.provide(layer), Effect.fork);

  return { incoming, outgoing, upstreamSent, upstream, captured, superseded, fiber };
});

type Harness = Effect.Effect.Success<ReturnType<typeof harness>>;

const connect = Effect.fn(function* (h: Harness) {
  yield* Queue.offer(h.incoming, START);

  const start = yield* Queue.take(h.upstreamSent);

  return JSON.parse(String(start));
});

const nextClose = (h: Harness): Effect.Effect<Socket.CloseEvent> =>
  Queue.take(h.outgoing).pipe(
    Effect.flatMap((frame) => (Socket.isCloseEvent(frame) ? Effect.succeed(frame) : nextClose(h))),
  );

const pingUntilClosed = (h: Harness): Effect.Effect<Socket.CloseEvent> =>
  Effect.gen(function* () {
    yield* Queue.offer(h.incoming, PING);

    const frame = yield* Queue.take(h.outgoing);

    if (Socket.isCloseEvent(frame)) return frame;
    yield* TestClock.adjust("30 seconds");

    return yield* pingUntilClosed(h);
  });

const tabRecord = (sandbox: { state: string; runtimeSessionId: string }) =>
  Option.some({
    conversation: {
      codingSandbox: {
        ...sandbox,
        terminalIdleUntil: null,
        previewMaxUntil: new Date(8 * 60 * 60 * 1000),
      },
    },
  } as unknown as TerminalTabRecord);

describe("terminal bridge", () => {
  it.effect("relays a tmux session between the browser and the sandbox", () =>
    Effect.gen(function* () {
      const h = yield* harness();

      yield* Queue.offer(h.incoming, START);
      yield* Queue.offer(h.incoming, new Uint8Array([108, 115]));

      const upstream = yield* Deferred.await(h.upstream);
      const start = JSON.parse(String(yield* Queue.take(h.upstreamSent)));

      expect(upstream.url).toBe("wss://pty.example.test/ws?token=secret");
      expect(start).toStrictEqual({
        type: "start",
        command: "tmux",
        args: [
          "new-session",
          "-A",
          "-s",
          "rei-tab-1",
          ";",
          "set",
          "-g",
          "status",
          "off",
          ";",
          "set",
          "-g",
          "mouse",
          "on",
        ],
        env: [
          "TERM=xterm-256color",
          "COLORTERM=truecolor",
          "LANG=C.UTF-8",
          "REINTERSECT=1",
          "REINTERSECT_SANDBOX=1",
        ],
        cwd: "/reintersect/sandbox/app",
        cols: 120,
        rows: 40,
      });
      expect(yield* Queue.take(h.upstreamSent)).toStrictEqual(new Uint8Array([108, 115]));

      yield* Queue.offer(h.incoming, JSON.stringify({ type: "resize", cols: 100, rows: 30 }));
      expect(JSON.parse(String(yield* Queue.take(h.upstreamSent)))).toStrictEqual({
        type: "resize",
        cols: 100,
        rows: 30,
      });

      yield* Queue.offer(h.incoming, PING);
      expect(yield* Queue.take(h.outgoing)).toBe(JSON.stringify({ type: "pong" }));

      upstream.emit(JSON.stringify({ type: "status" }));
      upstream.emit(new Uint8Array([36, 32]));
      expect(yield* Queue.take(h.outgoing)).toStrictEqual(new Uint8Array([36, 32]));
      expect(yield* Deferred.await(h.captured)).toStrictEqual({
        event: "agent_coding_terminal_connected",
        properties: {
          conversation_id: "conversation-1",
          tab_id: "tab-1",
          cols: 120,
          rows: 40,
          $insert_id: "terminal-connected-connection-1",
        },
      });

      upstream.emit(JSON.stringify({ type: "exit", code: 3 }));
      expect(yield* Queue.take(h.outgoing)).toBe(JSON.stringify({ type: "exit", code: 3 }));
      expect(yield* Queue.take(h.outgoing)).toMatchObject({ code: 1000, reason: "exit:3" });

      yield* Fiber.join(h.fiber);
      expect(upstream.closedWith).toBe(1000);
    }),
  );

  it.effect("rejects a session whose first frame is not start", () =>
    Effect.gen(function* () {
      const h = yield* harness();

      yield* Queue.offer(h.incoming, PING);

      expect(yield* nextClose(h)).toMatchObject({ code: 4000, reason: "protocolError" });
      yield* Fiber.join(h.fiber);
    }),
  );

  it.effect("rejects oversized control frames", () =>
    Effect.gen(function* () {
      const h = yield* harness();

      yield* connect(h);
      yield* Queue.offer(h.incoming, "x".repeat(4097));

      expect(yield* nextClose(h)).toMatchObject({ code: 4000 });
    }),
  );

  it.effect("reports a sandbox that no longer exists", () =>
    Effect.gen(function* () {
      const h = yield* harness({ missingSandbox: true });

      yield* Queue.offer(h.incoming, START);

      expect(yield* nextClose(h)).toMatchObject({ code: 4001, reason: "sandboxNotRunning" });
    }),
  );

  it.effect("closes the older socket when the tab reconnects elsewhere", () =>
    Effect.gen(function* () {
      const h = yield* harness();

      yield* connect(h);

      const upstream = yield* Deferred.await(h.upstream);

      yield* Deferred.succeed(h.superseded, undefined);

      expect(yield* nextClose(h)).toMatchObject({ code: 4006, reason: "superseded" });
      yield* Fiber.join(h.fiber);
      expect(upstream.closedWith).toBe(1000);
    }),
  );

  it.effect("closes an idle socket after the client stops pinging", () =>
    Effect.gen(function* () {
      const h = yield* harness();

      yield* connect(h);
      yield* TestClock.adjust("90 seconds");

      expect(yield* nextClose(h)).toMatchObject({ code: 4007, reason: "idle" });
    }),
  );

  it.effect.each([
    { name: "the tab was closed", lookup: Option.none(), code: 4005 },
    {
      name: "the sandbox stopped",
      lookup: tabRecord({ state: "Stopped", runtimeSessionId: "session-1" }),
      code: 4001,
    },
    {
      name: "the sandbox restarted",
      lookup: tabRecord({ state: "Running", runtimeSessionId: "session-2" }),
      code: 4002,
    },
  ])("ends the session at the lease tick when $name", ({ lookup, code }) =>
    Effect.gen(function* () {
      const h = yield* harness({ lookup: Effect.succeed(lookup) });

      yield* connect(h);

      expect(yield* pingUntilClosed(h)).toMatchObject({ code });
    }),
  );

  it.effect("skips a lease tick that hits a database error and closes on a later verdict", () =>
    Effect.gen(function* () {
      const ticks = yield* Ref.make(0);
      const renewals = yield* Ref.make(0);

      const running = tabRecord({ state: "Running", runtimeSessionId: "session-1" });
      const h = yield* harness({
        lookup: Ref.updateAndGet(ticks, (count) => count + 1).pipe(
          Effect.map((count) => (count === 1 ? running : Option.none())),
        ),
        renew: Ref.update(renewals, (count) => count + 1).pipe(
          Effect.zipRight(
            Effect.fail(
              new PrismaConnectionError({
                cause: {} as never,
                operation: "updateMany",
                model: "MemberAgentConversationCodingSandbox",
              }),
            ),
          ),
        ),
      });

      yield* connect(h);

      expect(yield* pingUntilClosed(h)).toMatchObject({ code: 4005, reason: "tabClosed" });
      expect(yield* Ref.get(ticks)).toBe(2);
      expect(yield* Ref.get(renewals)).toBe(1);
    }),
  );

  it.effect("skips a lease tick whose reauthentication is unavailable", () =>
    Effect.gen(function* () {
      const failing = yield* Ref.make(true);
      const h = yield* harness({
        lookup: Ref.getAndSet(failing, false).pipe(
          Effect.flatMap((fail) =>
            fail ? Effect.fail({ _tag: "DbError" as const }) : Effect.succeedNone,
          ),
        ),
      });

      yield* connect(h);

      expect(yield* pingUntilClosed(h)).toMatchObject({ code: 4005 });
    }),
  );
});
