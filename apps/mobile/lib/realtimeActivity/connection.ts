import type {
  ActivitySnapshot,
  ActivityState,
  ActivityStreamEvent,
} from "@reintersect/effect/schema";
import { Socket } from "@effect/platform";
import { RpcClientError } from "@effect/rpc/RpcClientError";
import { captureException } from "@sentry/react-native";
import { Duration, Effect, Fiber, ManagedRuntime, Stream } from "effect";
import { RealtimeActivityRPCClient } from "@/lib/effect/rpc";

const RECONNECT_DELAY = Duration.seconds(1);

const findSocketError = (error: unknown) => {
  if (Socket.isSocketError(error)) return error;
  if (!(error instanceof RpcClientError)) return undefined;
  return Socket.isSocketError(error.cause) ? error.cause : undefined;
};

const isRecoverableSocketFailure = (error: unknown) => {
  const socketError = findSocketError(error);
  if (!socketError) return false;
  if (socketError.reason === "Read" || socketError.reason === "Open") return true;
  if (socketError.reason === "OpenTimeout") return true;
  return (
    Socket.SocketCloseError.is(socketError) && !Socket.defaultCloseCodeIsError(socketError.code)
  );
};

const reportConnectionFailure = (error: unknown) =>
  Effect.sync(() => {
    if (!isRecoverableSocketFailure(error)) captureException(error);
  });

type ActivityClient = Effect.Effect.Success<typeof RealtimeActivityRPCClient>;

type ActivityRuntime = ManagedRuntime.ManagedRuntime<RealtimeActivityRPCClient, never>;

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

const dispatchActivityStreamEvent = (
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
  #runtime: ActivityRuntime | null = null;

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

    const runtime = this.#runtime;
    this.#runtime = null;
    if (runtime) runtime.dispose().catch((error: unknown) => captureException(error));
  }

  dispose() {
    this.disconnect();
  }

  runRpc<A>(effect: (client: ActivityClient) => Effect.Effect<A, unknown>) {
    const runtime = this.#runtime;
    if (!(this.#listenerReady && runtime)) return false;

    const runCommand = Effect.fn("realtimeActivity.connection.runCommand")(function* () {
      const client = yield* RealtimeActivityRPCClient;
      return yield* effect(client);
    });
    this.#commandQueue = this.#commandQueue
      .then(() => runCommand().pipe(Effect.catchAll(reportConnectionFailure), runtime.runPromise))
      .then(() => undefined)
      .catch((defect: unknown) => {
        captureException(defect);
      });

    return true;
  }

  #acquireRuntime(): ActivityRuntime {
    if (!this.#runtime) this.#runtime = ManagedRuntime.make(RealtimeActivityRPCClient.Default);
    return this.#runtime;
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
      const stream = client.ListenActivity(desiredState);
      yield* Stream.runForEach(stream, (event) =>
        Effect.sync(() => dispatchActivityStreamEvent(event, handlers)),
      );
    });
    this.#listenFiber = this.#acquireRuntime().runFork(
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
