import type {
  ActivitySnapshot,
  ActivityState,
  ActivityStreamEvent,
} from "@reintersect/effect/schema";
import { Socket } from "@effect/platform";
import { RpcClientError } from "@effect/rpc/RpcClientError";
import { captureException } from "@sentry/sveltekit";
import { Duration, Effect, Fiber, ManagedRuntime, Stream } from "effect";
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
  #commandQueue: Promise<void> = Promise.resolve();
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
    this.#clearReconnectTimer();
    this.#connect();
  }

  disconnect() {
    this.#isClosing = true;
    this.#listenGeneration += 1;
    this.#listenerReady = false;
    this.#clearReconnectTimer();
    const fiber = this.#listenFiber;
    this.#listenFiber = null;
    if (fiber) Effect.runFork(Fiber.interrupt(fiber));
  }

  /** Disconnects and tears down the runtime (and its WebSocket protocol layer). */
  dispose() {
    this.disconnect();
    this.#runtime.dispose().catch((error: unknown) => captureException(error));
  }

  get isReady() {
    return this.#listenerReady;
  }

  runRpc<A>(effect: (client: ActivityClient) => Effect.Effect<A, unknown>) {
    if (!this.#listenerReady) return false;

    const runCommand = Effect.fn("realtimeActivity.connection.runCommand")(function* () {
      const client = yield* RealtimeActivityRPCClient;
      return yield* effect(client);
    });
    this.#commandQueue = this.#commandQueue
      .then(() =>
        runCommand().pipe(Effect.catchAll(reportConnectionFailure), this.#runtime.runPromise),
      )
      .then(() => undefined)
      .catch((defect: unknown) => {
        captureException(defect);
      });

    return true;
  }

  #connect() {
    if (this.#listenFiber) return;

    this.#isClosing = false;
    const options = this.#options;
    const generation = this.#listenGeneration + 1;
    this.#listenGeneration = generation;
    const desiredState = options.getDesiredState();
    const handlers: ActivityStreamEventHandlers = {
      onReady: () => this.#markListenerReady(generation),
      onSnapshot: options.onSnapshot,
    };
    const listen = Effect.fn("realtimeActivity.connection.listen")(function* () {
      const client = yield* RealtimeActivityRPCClient;
      const stream = client("ListenActivity", desiredState);
      yield* Stream.runForEach(stream, (event) =>
        Effect.sync(() => dispatchActivityStreamEvent(event, handlers)),
      );
    });
    this.#listenFiber = this.#runtime.runFork(
      listen().pipe(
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
}
