const OPEN = 1;
const CLOSED = 3;

export class FakeWebSocket extends EventTarget {
  binaryType = "blob";
  identifier = 0;
  readyState = 0;
  readonly sent: Array<Uint8Array> = [];
  readonly url: string;

  constructor(url: string) {
    super();
    this.url = url;
  }

  send(message: Uint8Array) {
    this.sent.push(message);
  }

  close() {
    this.readyState = CLOSED;
  }

  open() {
    this.readyState = OPEN;
    this.dispatchEvent(new Event("open"));
  }

  receive(message: Uint8Array) {
    this.dispatchEvent(new MessageEvent("message", { data: message.buffer }));
  }

  drop() {
    this.readyState = CLOSED;
    this.dispatchEvent(new CloseEvent("close", { code: 1006, reason: "dropped" }));
  }
}

export const createFakeWebSockets = () => {
  const instances: Array<FakeWebSocket> = [];

  class TrackedWebSocket extends FakeWebSocket {
    constructor(url: string) {
      super(url);
      instances.push(this);
    }
  }

  return { instances, WebSocketPolyfill: TrackedWebSocket };
};
