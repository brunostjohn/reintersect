// THIS TYPE IS A CLUSTERFUCK, I'M SORRY
// THIS NEEDS TO DESPERATELY BE REFACTORED AND FIXED
// MAINLY FROM THE TYPESCRIPT SIDE BUT HOLY FUCK
// ---
// INCREMENT THIS COUNTER FOR EVERY HOUR WASTED FUCKING WITH THE TYPES
// Counter: 7

import type { Treaty } from "@elysiajs/eden";
import type { EdenWS } from "@elysiajs/eden/treaty";
import { watch } from "runed";
import { onDestroy } from "svelte";
import { dev } from "$app/environment";

type ExtractGeneric<Type> = Type extends EdenWS<infer X> ? X : never;

interface EdenWebSocketOptions<
  WS extends EdenWS,
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  HeartbeatMessage extends object = {},
> {
  onMessage?: (ws: WS, data: Treaty.OnMessage<ExtractGeneric<WS>["response"]>) => void;
  onOpen?: (ws: WS) => void;
  onClose?: (ws: WS) => void;
  onError?: (ws: WS, data: Treaty.OnMessage<ExtractGeneric<WS>["response"]>) => void;
  sendHeartbeat?: boolean;
  heartbeatMessage?: HeartbeatMessage;
  heartbeatTimeout?: number;
  heartbeatInterval?: number;
}

class EdenWebSocket<WS extends EdenWS, HeartbeatMessage extends object = { type: "heartbeat" }> {
  #getEdenWs: () => WS;

  #getOptions = $state<() => EdenWebSocketOptions<WS, HeartbeatMessage>>(() => ({}));

  #onMessageHandler = $derived(this.#getOptions().onMessage ?? (() => {}));

  #onOpenHandler = $derived(this.#getOptions().onOpen ?? (() => {}));

  #onCloseHandler = $derived(this.#getOptions().onClose ?? (() => {}));

  #onErrorHandler = $derived(this.#getOptions().onError ?? (() => {}));

  #heartbeatMessage = $derived(
    this.#getOptions().heartbeatMessage ?? ({ type: "heartbeat" } as HeartbeatMessage)
  );

  #heartbeatInterval = $derived(this.#getOptions().heartbeatInterval ?? 1000);

  #sendHeartbeat = $derived(this.#getOptions().sendHeartbeat ?? true);

  #ws = $state<WS | undefined>(undefined);

  #heartbeatTimeout = $derived(this.#getOptions().heartbeatTimeout ?? 2000);

  #lastMessageReceivedAt = $state<number>(Date.now());

  #heartbeatIntervalId = $state<ReturnType<typeof setInterval> | undefined>(undefined);

  #closedCleanly: boolean = false;

  #lastPingSentAt = $state<number>(Date.now());

  #unsentQueue = $state<ExtractGeneric<WS>["body"][]>([]);

  #reopenTimeoutId: ReturnType<typeof setTimeout> | undefined;

  #cleanupFunctions: (() => void)[] = [];

  #componentDestroyed = false;

  #createWebSocket() {
    if (!this.#getEdenWs || typeof this.#getEdenWs !== "function") {
      if (dev) console.error("GET EDEN WS IS UNDEFINED OR NOT A FUNCTION!!!!");
      return;
    }
    const ws = this.#getEdenWs();
    if (!ws) {
      if (dev) console.error("GET EDEN WS RETURN IS UNDEFINED!!!!");
      return;
    }
    this.#ws = ws;
    this.#lastMessageReceivedAt = Date.now();
    this.#lastPingSentAt = Date.now();
    const unlistenHandlers = this.#attachEventHandlers(ws);
    this.#cleanupFunctions.push(unlistenHandlers);
    if (dev) console.log("Created WebSocket", ws);
  }

  #dispatchUnlisteners() {
    if (!this.#cleanupFunctions || this.#cleanupFunctions.length === 0) return;
    console.log("Dispatching unlisteners", this.#cleanupFunctions);

    while (this.#cleanupFunctions.length > 0) {
      const cleanup = this.#cleanupFunctions.shift();
      if (cleanup) {
        cleanup();
      }
    }
  }

  constructor(
    getEdenWs: () => () => WS,
    options: () => EdenWebSocketOptions<WS, HeartbeatMessage>
  ) {
    this.#getEdenWs = getEdenWs();
    this.#getOptions = options;

    watch(
      () => getEdenWs(),
      () => {
        if (this.#closedCleanly || this.#componentDestroyed) return;
        this.#dispatchUnlisteners();
        this.#getEdenWs = getEdenWs();

        if (!this.#getEdenWs) {
          if (dev) console.error("GET EDEN WS IS UNDEFINED!!!!");
          return;
        }
        this.#createWebSocket();
      }
    );

    watch(
      () => this.#sendHeartbeat,
      () => {
        if (!this.#ws) return;

        if (this.#sendHeartbeat) {
          const cleanup = this.#scheduleHeartbeat(
            this.#ws,
            this.#heartbeatInterval,
            this.#heartbeatTimeout,
            this.#heartbeatMessage
          );
          this.#cleanupFunctions.push(cleanup);
        } else {
          this.#clearHeartbeatInterval();
        }
      }
    );

    onDestroy(() => {
      this.#componentDestroyed = true;
      if (this.#reopenTimeoutId) {
        clearTimeout(this.#reopenTimeoutId);
      }
      this.#clearHeartbeatInterval();
      this.#dispatchUnlisteners();
      this.#cleanupFunctions = [];
      this.#closedCleanly = true;
      if (this.#ws?.ws.readyState === WebSocket.OPEN) {
        this.#ws.close();
      }
    });
  }

  #scheduleHeartbeat(ws: WS, interval: number, timeout: number, message: HeartbeatMessage) {
    this.#heartbeatIntervalId = setInterval(
      () => this.#handleHeartbeat(ws, interval, timeout, message),
      interval / 10
    );

    return () => {
      this.#clearHeartbeatInterval();
    };
  }

  #clearHeartbeatInterval() {
    if (this.#heartbeatIntervalId) {
      clearInterval(this.#heartbeatIntervalId);
      this.#heartbeatIntervalId = undefined;
    }
  }

  #handleHeartbeat(ws: WS, interval: number, timeout: number, message: HeartbeatMessage) {
    if (this.#componentDestroyed) {
      clearInterval(this.#heartbeatIntervalId);
      return;
    }

    if (this.#ws?.ws.readyState !== WebSocket.OPEN) {
      return;
    }

    const timeNow = Date.now();

    if (this.#lastMessageReceivedAt + timeout <= timeNow) {
      if (dev)
        console.warn(
          `Heartbeat timed out, closing connection, last message received ${timeNow - this.#lastMessageReceivedAt}ms ago, last ping sent ${timeNow - this.#lastPingSentAt}ms ago, interval: ${interval}ms, timeout: ${timeout}ms`
        );
      ws.close();
      return;
    }

    if (
      this.#lastMessageReceivedAt + interval <= timeNow &&
      this.#lastPingSentAt + interval <= timeNow
    ) {
      try {
        ws.send(message);
        this.#lastPingSentAt = Date.now();
      } catch (err: unknown) {
        if (dev)
          console.error(
            "Heartbeat failed, closing connection",
            err instanceof Error ? err.message : err
          );
        this.#closeAndReopen();
      }
    }
  }

  #scheduleReopen() {
    if (this.#reopenTimeoutId) {
      clearTimeout(this.#reopenTimeoutId);
    }

    this.#reopenTimeoutId = setTimeout(() => {
      if (this.#componentDestroyed) {
        if (this.#reopenTimeoutId) {
          clearTimeout(this.#reopenTimeoutId);
        }
        return;
      }
      this.#dispatchUnlisteners();
      this.#cleanupFunctions = [];
      this.#createWebSocket();

      if (this.#sendHeartbeat && this.#ws) {
        const cleanup = this.#scheduleHeartbeat(
          this.#ws,
          this.#heartbeatInterval,
          this.#heartbeatTimeout,
          this.#heartbeatMessage
        );
        this.#cleanupFunctions.push(cleanup);
      } else {
        this.#clearHeartbeatInterval();
      }

      this.#reopenTimeoutId = undefined;
    }, 100);
  }

  #attachEventHandlers(ws: WS) {
    const createWebSocketCb =
      <T extends Treaty.OnMessage<ExtractGeneric<WS>["body"]> | Event | CloseEvent | ErrorEvent>(
        cb: (ws: WS, data: T) => void,
        ws: WS
      ) =>
      (data: T) => {
        cb(ws, data);
      };
    const onMessage = createWebSocketCb(this.#onMessage.bind(this), ws);
    const onOpen = createWebSocketCb(this.#onOpen.bind(this), ws);
    const onClose = createWebSocketCb(this.#onClose.bind(this), ws);
    const onError = createWebSocketCb(this.#onError.bind(this), ws);

    // @ts-expect-error - badly typed
    ws.on("message", onMessage);
    ws.on("open", onOpen);
    ws.on("close", onClose);
    // @ts-expect-error - badly typed
    ws.on("error", onError);

    return () => {
      // @ts-expect-error - badly typed
      ws.off("message", onMessage);
      ws.off("open", onOpen);
      ws.off("close", onClose);
      // @ts-expect-error - badly typed
      ws.off("error", onError);
    };
  }

  #onMessage(ws: WS, data: Treaty.OnMessage<ExtractGeneric<WS>["body"]>) {
    this.#lastMessageReceivedAt = Date.now();
    if (data.data?.type === "heartbeat") {
      this.#lastPingSentAt = Date.now();
      return;
    }
    this.#onMessageHandler(ws, data);
  }

  #onOpen(ws: WS) {
    if (this.#reopenTimeoutId) {
      clearTimeout(this.#reopenTimeoutId);
      this.#reopenTimeoutId = undefined;
    }

    this.#sendUnsentQueue();

    this.#onOpenHandler(ws);
  }

  #closeAndReopen() {
    this.#ws?.close();
    this.#ws = undefined;
    this.#scheduleReopen();
  }

  close() {
    this.#closedCleanly = true;
    this.#ws?.close();
  }

  #onClose(ws: WS) {
    this.#onCloseHandler(ws);
    this.#clearHeartbeatInterval();

    if (!this.#closedCleanly) {
      this.#closeAndReopen();
    }
  }

  #onError(ws: WS, data: Treaty.OnMessage<ExtractGeneric<WS>["body"]>) {
    this.#closeAndReopen();
    this.#onErrorHandler(ws, data);
  }

  get open() {
    return this.#ws?.ws.readyState === WebSocket.OPEN;
  }

  send(data: ExtractGeneric<WS>["body"]): this {
    if (this.#ws?.ws.readyState === WebSocket.OPEN) {
      this.#ws?.send(data);
    } else {
      this.#unsentQueue.push(data);
    }
    return this;
  }

  #sendUnsentQueue() {
    while (this.#unsentQueue.length > 0) {
      const data = this.#unsentQueue.shift();

      if (data) {
        this.#ws?.send(data);
      }
    }
  }
}

export const useEdenWebSocket = <
  WS extends EdenWS,
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  HeartbeatMessage extends object = {},
>(
  getEdenWs: () => () => WS,
  options: () => EdenWebSocketOptions<WS, HeartbeatMessage>
) => new EdenWebSocket<WS, HeartbeatMessage>(getEdenWs, options);
