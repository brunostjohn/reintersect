import type { VercelPtyResizeFrame, VercelSandboxError } from "@reintersect/effect/services";
import type { TerminalBridgeOptions, TerminalCloseKey } from "#terminal/types";
import { Buffer } from "node:buffer";
import { Socket } from "@effect/platform";
import {
  TERMINAL_CLIENT_IDLE_MS,
  TERMINAL_CLOSE_CODES,
  TERMINAL_LEASE_RENEW_INTERVAL,
  TERMINAL_MAX_INPUT_FRAME_BYTES,
  TERMINAL_MAX_TEXT_FRAME_BYTES,
  TERMINAL_START_TIMEOUT,
  TerminalClientFrame,
  TerminalDimensions,
  type TerminalServerFrame,
} from "@reintersect/effect/codingTerminal";
import {
  AnalyticsService,
  interactiveSocketUrl,
  VercelPtyExitFrame,
  VercelSandbox,
} from "@reintersect/effect/services";
import {
  Clock,
  Deferred,
  Duration,
  Effect,
  Match,
  Option,
  Predicate,
  Queue,
  Ref,
  Schedule,
  Schema,
} from "effect";
import { renewSandboxLease } from "#sandboxLeases/renew";
import { TerminalClosed } from "#terminal/types";
import { awaitInteractiveHealth, terminalStartFrame } from "#terminal/upstream";

const INBOUND_BACKLOG_FRAMES = 1024;
const IDLE_CHECK_INTERVAL = Duration.seconds(30);
const UPSTREAM_OPEN_TIMEOUT = Duration.seconds(10);

const StartFrame = Schema.parseJson(
  Schema.Struct({ type: Schema.Literal("start"), ...TerminalDimensions.fields }),
);
const ControlFrame = Schema.parseJson(TerminalClientFrame);
const ExitFrame = Schema.parseJson(VercelPtyExitFrame);

export const bridgeTerminal = Effect.fn("terminal.bridge")(function* <
  E extends { readonly _tag: string },
  R,
>({ socket, actor, target, superseded, lookup }: TerminalBridgeOptions<E, R>) {
  const provider = yield* VercelSandbox;
  const analytics = yield* AnalyticsService;

  const downWrite = yield* socket.writer;
  const inbound = yield* Queue.bounded<string | Uint8Array>(INBOUND_BACKLOG_FRAMES);
  const lastClientFrameAt = yield* Ref.make(yield* Clock.currentTimeMillis);
  const started = yield* Deferred.make<void, Socket.SocketError>();
  const firstOutput = yield* Deferred.make<void>();

  const closeSocket = (code: number, reason: string) =>
    downWrite(new Socket.CloseEvent(code, reason)).pipe(
      Effect.ignore,
      Effect.zipRight(Effect.fail(new TerminalClosed({ code, reason }))),
    );
  const close = (key: TerminalCloseKey) => closeSocket(TERMINAL_CLOSE_CODES[key], key);

  const receive = (data: string | Uint8Array) =>
    Effect.gen(function* () {
      const size = Predicate.isString(data) ? Buffer.byteLength(data) : data.byteLength;
      const limit = Predicate.isString(data)
        ? TERMINAL_MAX_TEXT_FRAME_BYTES
        : TERMINAL_MAX_INPUT_FRAME_BYTES;

      if (size > limit || !inbound.unsafeOffer(data)) return yield* close("protocolError");
      yield* Ref.set(lastClientFrameAt, yield* Clock.currentTimeMillis);
    });

  const leaseVerdict = Effect.gen(function* () {
    const record = yield* lookup;

    if (Option.isNone(record)) return Option.some<TerminalCloseKey>("tabClosed");

    const sandbox = Option.fromNullable(record.value.conversation.codingSandbox).pipe(
      Option.filter(({ state }) => state === "Running"),
    );

    if (Option.isNone(sandbox)) return Option.some<TerminalCloseKey>("sandboxNotRunning");
    if (sandbox.value.runtimeSessionId !== target.runtimeSessionId) {
      return Option.some<TerminalCloseKey>("sessionChanged");
    }
    if (sandbox.value.previewMaxUntil === null) return Option.some<TerminalCloseKey>("leaseLost");

    const renewed = yield* renewSandboxLease({
      kind: "terminal",
      sandboxId: target.sandboxId,
      sandboxName: target.sandboxName,
      runtimeSessionId: target.runtimeSessionId,
      idleUntil: sandbox.value.terminalIdleUntil,
      maxUntil: sandbox.value.previewMaxUntil,
    }).pipe(Effect.catchTag("VercelSandboxNotFoundError", () => Effect.succeed(null)));

    return renewed === null ? Option.some<TerminalCloseKey>("leaseLost") : Option.none();
  }).pipe(
    Effect.catchAll((error) =>
      Effect.logWarning("Terminal lease tick skipped").pipe(
        Effect.annotateLogs("error", error._tag),
        Effect.as(Option.none<TerminalCloseKey>()),
      ),
    ),
  );

  const closeForProviderError = (error: VercelSandboxError) =>
    Match.value(error).pipe(
      Match.tag("VercelSandboxNotFoundError", "VercelSandboxConflictError", () =>
        close("sandboxNotRunning"),
      ),
      Match.orElse(() => close("upstreamUnavailable")),
    );

  const session = Effect.gen(function* () {
    const first = yield* Queue.take(inbound).pipe(
      Effect.timeout(TERMINAL_START_TIMEOUT),
      Effect.catchTag("TimeoutException", () => close("protocolError")),
    );
    const start = yield* Option.liftPredicate(first, Predicate.isString).pipe(
      Option.flatMap(Schema.decodeUnknownOption(StartFrame)),
      Option.match({ onNone: () => close("protocolError"), onSome: Effect.succeed }),
    );

    const interactive = yield* provider.getSandboxWithoutResume(target.sandboxName).pipe(
      Effect.flatMap((sandbox) => sandbox.openInteractive),
      Effect.catchAll(closeForProviderError),
    );

    yield* awaitInteractiveHealth(interactive.url).pipe(
      Effect.catchTags({
        RequestError: () => close("upstreamUnavailable"),
        ResponseError: () => close("upstreamUnavailable"),
        TimeoutException: () => close("upstreamUnavailable"),
      }),
    );

    const upstream = yield* Socket.makeWebSocket(
      interactiveSocketUrl(interactive.url, interactive.token),
      { openTimeout: UPSTREAM_OPEN_TIMEOUT, closeCodeIsError: () => false },
    );
    const upWrite = yield* upstream.writer;
    const startFrame = terminalStartFrame({
      tabId: target.tabId,
      cwd: target.cwd,
      cols: start.cols,
      rows: start.rows,
    });

    yield* Deferred.await(firstOutput).pipe(
      Effect.zipRight(
        analytics.sessionFromAuth(actor).capture("agent_coding_terminal_connected", {
          conversation_id: target.conversationId,
          tab_id: target.tabId,
          cols: start.cols,
          rows: start.rows,
          $insert_id: `terminal-connected-${target.connectionId}`,
        }),
      ),
      Effect.ignore,
      Effect.forkScoped,
    );

    const forwardOutput = (data: string | Uint8Array) =>
      Match.value(data).pipe(
        Match.when(Predicate.isString, (text) =>
          Option.match(Schema.decodeUnknownOption(ExitFrame)(text), {
            onNone: () => Effect.logDebug("Ignored an unknown terminal control frame"),
            onSome: ({ code }) =>
              downWrite(JSON.stringify({ type: "exit", code } satisfies TerminalServerFrame)).pipe(
                Effect.ignore,
                Effect.zipRight(closeSocket(1000, `exit:${code}`)),
              ),
          }),
        ),
        Match.orElse((bytes) =>
          downWrite(bytes).pipe(
            Effect.zipRight(Deferred.succeed(firstOutput, undefined)),
            Effect.asVoid,
          ),
        ),
      );

    const control = (text: string) =>
      Option.match(Schema.decodeUnknownOption(ControlFrame)(text), {
        onNone: () => close("protocolError"),
        onSome: (frame) =>
          Match.value(frame).pipe(
            Match.discriminatorsExhaustive("type")({
              start: () => close("protocolError"),
              resize: ({ cols, rows }) =>
                upWrite(
                  JSON.stringify({ type: "resize", cols, rows } satisfies VercelPtyResizeFrame),
                ),
              ping: () => downWrite(JSON.stringify({ type: "pong" } satisfies TerminalServerFrame)),
            }),
          ),
      });

    const upstreamPump = upstream
      .runRaw(forwardOutput, {
        onOpen: upWrite(JSON.stringify(startFrame)).pipe(
          Effect.intoDeferred(started),
          Effect.asVoid,
        ),
      })
      .pipe(
        Effect.zipRight(close("upstreamUnavailable")),
        Effect.catchTag("SocketError", () => close("upstreamUnavailable")),
      );
    const inputPump = Deferred.await(started).pipe(
      Effect.zipRight(
        Queue.take(inbound).pipe(
          Effect.flatMap((data) =>
            Match.value(data).pipe(Match.when(Predicate.isString, control), Match.orElse(upWrite)),
          ),
          Effect.forever,
        ),
      ),
      Effect.catchTag("SocketError", () => close("upstreamUnavailable")),
    );
    const idleWatchdog = Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;
      const lastFrameAt = yield* Ref.get(lastClientFrameAt);

      if (now - lastFrameAt >= TERMINAL_CLIENT_IDLE_MS) return yield* close("idle");
    }).pipe(Effect.schedule(Schedule.spaced(IDLE_CHECK_INTERVAL)));
    const leaseTick = leaseVerdict.pipe(
      Effect.flatMap(Option.match({ onNone: () => Effect.void, onSome: close })),
      Effect.schedule(Schedule.spaced(TERMINAL_LEASE_RENEW_INTERVAL).pipe(Schedule.jittered)),
    );

    return yield* upstreamPump.pipe(
      Effect.raceFirst(inputPump),
      Effect.raceFirst(idleWatchdog),
      Effect.raceFirst(leaseTick),
    );
  });

  yield* socket.runRaw(receive).pipe(
    Effect.raceFirst(session),
    Effect.raceFirst(Deferred.await(superseded).pipe(Effect.zipRight(close("superseded")))),
    Effect.asVoid,
    Effect.catchTags({
      TerminalClosed: ({ code }) => Effect.annotateCurrentSpan("terminal.close_code", code),
      SocketError: () => Effect.void,
    }),
  );
});
