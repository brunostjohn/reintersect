/* eslint-disable max-classes-per-file */

// THIS TYPE IS A CLUSTERFUCK, I'M SORRY
// THIS NEEDS TO DESPERATELY BE REFACTORED AND FIXED
// MAINLY FROM THE TYPESCRIPT SIDE BUT HOLY FUCK
// ---
// INCREMENT THIS COUNTER FOR EVERY HOUR WASTED FUCKING WITH THE TYPES
// Counter: 7

import { type InputSchema, type MaybeArray } from "elysia";
import type { Treaty } from "@elysiajs/eden";
import type { EdenTreaty } from "@elysiajs/eden/treaty";
import { watch } from "runed";
import { dev } from "$app/environment";

type ExtractGeneric<Type> = Type extends EdenWS<infer X> ? X : never;

interface EdenWebSocketOptions<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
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

  #unsentQueue = $state<MaybeArray<ExtractGeneric<WS>["body"]>[]>([]);

  #reopenTimeoutId: ReturnType<typeof setTimeout> | undefined;

  #cleanupFunctions = $state<(() => void)[]>([]);

  #createWebSocket() {
    const ws = this.#getEdenWs();
    this.#ws = ws;
    this.#lastMessageReceivedAt = Date.now();
    this.#lastPingSentAt = Date.now();
    const unlistenHandlers = this.#attachEventHandlers(ws);
    this.#cleanupFunctions.push(unlistenHandlers);
  }

  #dispatchUnlisteners() {
    while (this.#cleanupFunctions.length > 0) {
      const cleanup = this.#cleanupFunctions.shift();
      if (cleanup) {
        cleanup();
      }
    }
  }

  constructor(getEdenWs: () => WS, options: () => EdenWebSocketOptions<WS, HeartbeatMessage>) {
    this.#getEdenWs = getEdenWs;
    this.#getOptions = options;

    watch(
      () => getEdenWs,
      () => {
        this.#dispatchUnlisteners();
        this.#getEdenWs = getEdenWs;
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

  send(data: MaybeArray<ExtractGeneric<WS>["body"]>): this {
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-empty-object-type
export const useEdenWebSocket = <
  WS extends EdenWS,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-empty-object-type
  HeartbeatMessage extends object = {},
>(
  getEdenWs: () => WS,
  options: () => EdenWebSocketOptions<WS, HeartbeatMessage>
) => new EdenWebSocket<WS, HeartbeatMessage>(getEdenWs, options);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare class EdenWS<in out Schema extends InputSchema<any> = InputSchema> {
  ws: WebSocket;

  url: string;

  constructor(url: string);

  send(data: MaybeArray<Schema["body"]>): this;

  on<K extends keyof WebSocketEventMap>(
    type: K,
    listener: (event: EdenTreaty.WSEvent<K, Schema["response"]>) => void,
    options?: boolean | AddEventListenerOptions
  ): this;

  off<K extends keyof WebSocketEventMap>(
    type: K,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    listener: (this: WebSocket, ev: WebSocketEventMap[K]) => any,
    options?: boolean | EventListenerOptions
  ): this;

  subscribe(
    onMessage: (event: EdenTreaty.WSEvent<"message", Schema["response"]>) => void,
    options?: boolean | AddEventListenerOptions
  ): this;

  addEventListener<K extends keyof WebSocketEventMap>(
    type: K,
    listener: (event: EdenTreaty.WSEvent<K, Schema["response"]>) => void,
    options?: boolean | AddEventListenerOptions
  ): this;

  removeEventListener<K extends keyof WebSocketEventMap>(
    type: K,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    listener: (this: WebSocket, ev: WebSocketEventMap[K]) => any,
    options?: boolean | EventListenerOptions
  ): this;

  close(): this;
}
