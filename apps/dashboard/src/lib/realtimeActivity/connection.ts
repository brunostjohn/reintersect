import type {
  ActivitySnapshot,
  ActivityState,
  ActivityStreamEvent,
} from "@reintersect/effect/schema";
import { Socket } from "@effect/platform";
import { RpcClientError } from "@effect/rpc/RpcClientError";
import { captureException } from "@sentry/sveltekit";
import { Cause, Duration, Effect, Fiber, Mailbox, ManagedRuntime, Stream } from "effect";
import { RealtimeActivityRPCClient } from "$lib/effect";

const RECONNECT_DELAY = Duration.seconds(1);

const findSocketError = (error: unknown) => {
  if (Socket.isSocketError(error)) return error;
  if (!(error instanceof RpcClientError)) return undefined;
  return Socket.isSocketError(error.cause) ? error.cause : undefined;
};

/** Socket churn that the connection lifecycle repairs without user action. */
export const isRecoverableSocketFailure = (error: unknown) => {
  const socketError = findSocketError(error);
  if (!socketError) return false;
  if (socketError.reason === "Read") return true;
  return (
    Socket.SocketCloseError.is(socketError) && !Socket.defaultCloseCodeIsError(socketError.code)
  );
};

const reportConnectionFailure = (error: unknown) =>
  Effect.sync(() => {
    if (!isRecoverableSocketFailure(error)) captureException(error);
  });

type ActivityClient = Effect.Effect.Success<typeof RealtimeActivityRPCClient>;
type ActivityCommand = (client: ActivityClient) => Effect.Effect<unknown, unknown>;

interface RealtimeActivityConnectionOptions {
  readonly getDesiredState: () => ActivityState;
  readonly hasDesiredState: () => boolean;
  readonly onListenerReady: () => void;
  readonly onSnapshot: (snapshot: ActivitySnapshot) => void;
  readonly onStreamClosed: () => void;
}

interface ActivityStreamEventHandlers {
  readonly onReady: () => void;
  readonly onSnapshot: (snapshot: ActivitySnapshot) => void;
}

export const dispatchActivityStreamEvent = (
  event: ActivityStreamEvent,
  handlers: ActivityStreamEventHandlers,
) => {
  if (event.kind === "activityReady") {
    handlers.onReady();
    return;
  }
  handlers.onSnapshot(event);
};

export class RealtimeActivityConnection {
  #commandMailbox: Mailbox.Mailbox<ActivityCommand> | null = null;
  #connectScheduled = false;
  #disposed = false;
  #isClosing = false;
  #listenGeneration = 0;
  #listenFiber: Fiber.RuntimeFiber<void, unknown> | null = null;
  #listenerReady = false;
  #options: RealtimeActivityConnectionOptions;
  #reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  #runtime = ManagedRuntime.make(RealtimeActivityRPCClient.layer);

  constructor(options: RealtimeActivityConnectionOptions) {
    this.#options = options;
  }

  ensureConnected() {
    if (this.#disposed) return;

    this.#clearReconnectTimer();
    if (this.#listenFiber || this.#connectScheduled) return;

    this.#connectScheduled = true;
    queueMicrotask(() => {
      if (!this.#connectScheduled) return;
      this.#connectScheduled = false;
      this.#connect();
    });
  }

  disconnect() {
    const fiber = this.#detachConnection();
    if (fiber) Effect.runFork(Fiber.interrupt(fiber));
  }

  /** Disconnects and tears down the runtime (and its WebSocket protocol layer). */
  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;

    const fiber = this.#detachConnection();
    const disposeRuntime = fiber
      ? Fiber.interrupt(fiber).pipe(Effect.andThen(this.#runtime.disposeEffect))
      : this.#runtime.disposeEffect;
    Effect.runFork(
      disposeRuntime.pipe(
        Effect.catchAllCause((cause) => Effect.sync(() => captureException(Cause.squash(cause)))),
      ),
    );
  }

  get isReady() {
    return this.#listenerReady;
  }

  runRpc<A>(command: (client: ActivityClient) => Effect.Effect<A, unknown>) {
    const mailbox = this.#commandMailbox;
    if (this.#disposed || !this.#listenerReady || !mailbox) return false;

    return mailbox.unsafeOffer(command);
  }

  #connect() {
    if (this.#disposed || this.#listenFiber) return;

    this.#isClosing = false;
    const options = this.#options;
    const generation = this.#listenGeneration + 1;
    this.#listenGeneration = generation;
    const desiredState = options.getDesiredState();
    const handlers: ActivityStreamEventHandlers = {
      onReady: () => this.#markListenerReady(generation),
      onSnapshot: options.onSnapshot,
    };
    const listen = Effect.scoped(
      Effect.gen(this, function* () {
        const client = yield* RealtimeActivityRPCClient;

        const mailbox = yield* Effect.acquireRelease(
          Mailbox.make<ActivityCommand>(),
          (acquiredMailbox) => acquiredMailbox.shutdown.pipe(Effect.asVoid),
        );

        if (generation !== this.#listenGeneration || this.#disposed) return;
        this.#commandMailbox = mailbox;

        yield* Mailbox.toStream(mailbox).pipe(
          Stream.runForEach((command) =>
            command(client).pipe(
              Effect.catchAll(reportConnectionFailure),
              Effect.catchAllCause((cause) => {
                if (Cause.isInterruptedOnly(cause)) return Effect.failCause(cause);
                return Effect.sync(() => captureException(Cause.squash(cause)));
              }),
            ),
          ),
          Effect.forkScoped,
        );

        const stream = client("ListenActivity", desiredState);
        yield* Stream.runForEach(stream, (event) =>
          Effect.sync(() => dispatchActivityStreamEvent(event, handlers)),
        );
      }),
    );
    this.#listenFiber = this.#runtime.runFork(
      listen.pipe(
        Effect.catchAll(reportConnectionFailure),
        Effect.ensuring(Effect.sync(() => this.#handleStreamClosed(generation))),
      ),
    );
  }

  #markListenerReady(generation: number) {
    if (generation !== this.#listenGeneration || !this.#listenFiber || this.#listenerReady) return;
    this.#listenerReady = true;
    this.#options.onListenerReady();
  }

  #handleStreamClosed(generation: number) {
    if (generation !== this.#listenGeneration) return;

    const shouldReconnect = !this.#isClosing && this.#options.hasDesiredState();
    this.#commandMailbox = null;
    this.#listenFiber = null;
    this.#listenerReady = false;
    this.#options.onStreamClosed();

    if (shouldReconnect) {
      this.#reconnectTimer = setTimeout(() => this.#connect(), Duration.toMillis(RECONNECT_DELAY));
    }

    this.#isClosing = false;
  }

  #clearReconnectTimer() {
    if (this.#reconnectTimer) clearTimeout(this.#reconnectTimer);
    this.#reconnectTimer = null;
  }

  #detachConnection() {
    this.#isClosing = true;
    this.#connectScheduled = false;
    this.#listenGeneration += 1;
    this.#listenerReady = false;
    this.#clearReconnectTimer();

    const mailbox = this.#commandMailbox;
    this.#commandMailbox = null;
    if (mailbox) Effect.runSync(mailbox.shutdown);

    const fiber = this.#listenFiber;
    this.#listenFiber = null;
    return fiber;
  }
}
