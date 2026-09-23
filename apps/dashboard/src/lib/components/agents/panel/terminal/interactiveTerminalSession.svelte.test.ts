import type { AgentCodingSandboxState } from "@reintersect/database/zero";
import type { TerminalFrameWriter, TerminalTransport, TerminalTransportOptions } from "./types.ts";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  InteractiveTerminalSession,
  RESIZE_DEBOUNCE_MS,
} from "./interactiveTerminalSession.svelte";
import { encodeInput, encodeResize } from "./terminalFrames";

interface FakeTerminalHandle {
  cols: number;
  rows: number;
  keyHandler: ((event: KeyboardEvent) => boolean) | undefined;
  written: Array<Uint8Array | string>;
  heldWrites: Array<() => void>;
  focusCount: number;
  resize: (cols: number, rows: number) => void;
  input: (data: string) => void;
}

const xterm = vi.hoisted(() => ({
  terminals: [] as FakeTerminalHandle[],
  holdWrites: false,
}));

vi.mock("@xterm/xterm", () => {
  class Terminal {
    cols = 80;
    rows = 24;
    element: HTMLElement | undefined;
    modes = { applicationCursorKeysMode: false };
    options: Record<string, unknown> = {};
    keyHandler: ((event: KeyboardEvent) => boolean) | undefined;
    written: Array<Uint8Array | string> = [];
    heldWrites: Array<() => void> = [];
    focusCount = 0;
    #dataListeners: Array<(data: string) => void> = [];
    #resizeListeners: Array<() => void> = [];

    constructor() {
      xterm.terminals.push(this);
    }

    attachCustomKeyEventHandler(handler: (event: KeyboardEvent) => boolean) {
      this.keyHandler = handler;
    }

    loadAddon() {}

    open(node: HTMLElement) {
      this.element = node;
    }

    onData(listener: (data: string) => void) {
      this.#dataListeners.push(listener);
      return { dispose: () => undefined };
    }

    onBinary() {
      return { dispose: () => undefined };
    }

    onResize(listener: () => void) {
      this.#resizeListeners.push(listener);
      return { dispose: () => undefined };
    }

    resize(cols: number, rows: number) {
      this.cols = cols;
      this.rows = rows;
      for (const listener of this.#resizeListeners) listener();
    }

    write(data: Uint8Array | string, done?: () => void) {
      this.written.push(data);
      if (!done) return;
      if (xterm.holdWrites) this.heldWrites.push(done);
      else done();
    }

    input(data: string) {
      for (const listener of this.#dataListeners) listener(data);
    }

    focus() {
      this.focusCount += 1;
    }

    reset() {}

    dispose() {}
  }

  return { Terminal };
});

vi.mock("@xterm/addon-fit", () => ({
  FitAddon: class FakeFitAddon {
    proposeDimensions() {
      return { cols: 100, rows: 30 };
    }
  },
}));

vi.mock("svelte-sonner", () => ({ toast: vi.fn() }));

const createRecordingTransport = () => {
  const calls: TerminalTransportOptions[] = [];
  const stops = { count: 0 };
  const transport: TerminalTransport = (options) => {
    calls.push(options);

    return {
      stop: () => {
        stops.count += 1;
      },
    };
  };

  return { calls, stops, transport };
};

const surfaceNode = (width: number) => {
  const node = document.createElement("div");
  Object.defineProperty(node, "clientWidth", { configurable: true, value: width });
  Object.defineProperty(node, "clientHeight", { configurable: true, value: 360 });

  return node;
};

const setup = (initial: AgentCodingSandboxState | undefined = "Running") => {
  const sandbox = $state({ state: initial });
  const recording = createRecordingTransport();
  const sessions: InteractiveTerminalSession[] = [];
  const destroy = $effect.root(() => {
    sessions.push(
      new InteractiveTerminalSession({
        tabId: "tab-1",
        conversationId: () => "conversation-1",
        sandboxState: () => sandbox.state,
        transport: recording.transport,
      }),
    );
  });
  flushSync();

  const [session] = sessions;
  if (!session) throw new Error("session was not created");

  return { session, sandbox, recording, destroy };
};

const terminalAt = (index: number) => {
  const terminal = xterm.terminals[index];
  if (!terminal) throw new Error(`terminal ${index} was not created`);

  return terminal;
};

const connect = (options: TerminalTransportOptions | undefined) => {
  if (!options) throw new Error("transport was not opened");

  const write = vi.fn<TerminalFrameWriter>();
  options.onReady(write);

  return write;
};

beforeEach(() => {
  xterm.terminals.length = 0;
  xterm.holdWrites = false;
  vi.stubGlobal(
    "ResizeObserver",
    class FakeResizeObserver {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("InteractiveTerminalSession connection gating", () => {
  it("connects only once armed, measured and running", () => {
    const { session, sandbox, recording, destroy } = setup("Stopped");
    const detach = session.attachment(surfaceNode(800));

    expect(recording.calls).toHaveLength(0);

    session.arm();
    expect(recording.calls).toHaveLength(0);

    sandbox.state = "Running";
    flushSync();
    expect(recording.calls).toHaveLength(1);
    expect(session.connection).toBe("connecting");

    detach?.();
    destroy();
  });

  it("waits for a measurable surface", () => {
    const { session, recording, destroy } = setup();

    session.arm();
    const detach = session.attachment(surfaceNode(0));

    expect(recording.calls).toHaveLength(0);

    detach?.();
    destroy();
  });

  it("opens the transport with the conversation, tab and fitted dimensions", () => {
    const { session, recording, destroy } = setup();

    session.arm();
    const detach = session.attachment(surfaceNode(800));
    const [options] = recording.calls;

    expect(options?.conversationId).toBe("conversation-1");
    expect(options?.tabId).toBe("tab-1");
    expect(options?.dimensions()).toEqual({ cols: 100, rows: 30 });

    detach?.();
    destroy();
  });
});

describe("InteractiveTerminalSession transport lifecycle", () => {
  it("debounces resize frames while connected", () => {
    vi.useFakeTimers();
    const { session, recording, destroy } = setup();

    session.arm();
    const detach = session.attachment(surfaceNode(800));
    const write = connect(recording.calls[0]);

    terminalAt(0).resize(90, 20);
    terminalAt(0).resize(110, 25);
    vi.advanceTimersByTime(RESIZE_DEBOUNCE_MS - 1);
    expect(write).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(encodeResize({ cols: 110, rows: 25 }));

    detach?.();
    destroy();
  });

  it("stops when the sandbox leaves Running and reconnects when it returns", () => {
    const { session, sandbox, recording, destroy } = setup();

    session.arm();
    const detach = session.attachment(surfaceNode(800));
    connect(recording.calls[0]);
    expect(session.connection).toBe("connected");

    sandbox.state = "Stopped";
    flushSync();
    expect(recording.stops.count).toBe(1);
    expect(session.connection).toBe("idle");

    sandbox.state = "Running";
    flushSync();
    expect(recording.calls).toHaveLength(2);

    detach?.();
    destroy();
  });

  it("records the exit and restarts a fresh shell on request", () => {
    const { session, recording, destroy } = setup();

    session.arm();
    const detach = session.attachment(surfaceNode(800));
    const [options] = recording.calls;
    connect(options);
    options?.onExit(1);
    options?.onClosed({ kind: "closed", reason: "exit" });

    expect(session.connection).toBe("closed");
    expect(session.closeReason).toBe("exit");
    expect(session.exitCode).toBe(1);

    session.restart();
    expect(recording.calls).toHaveLength(2);
    expect(session.connection).toBe("connecting");
    expect(session.exitCode).toBeNull();

    detach?.();
    destroy();
  });

  it("marks exhausted retries and ignores callbacks from a stopped transport", () => {
    const { session, recording, destroy } = setup();

    session.arm();
    const detach = session.attachment(surfaceNode(800));
    const [first] = recording.calls;
    first?.onRetrying();
    expect(session.connection).toBe("retrying");

    first?.onClosed({ kind: "exhausted" });
    expect(session.connection).toBe("exhausted");

    session.restart();
    first?.onClosed({ kind: "closed", reason: "lease_lost" });
    expect(session.connection).toBe("connecting");

    detach?.();
    destroy();
  });

  it("writes output bytes straight to the terminal", () => {
    const { session, recording, destroy } = setup();

    session.arm();
    const detach = session.attachment(surfaceNode(800));
    const bytes = new Uint8Array([104, 105]);
    recording.calls[0]?.onOutput(bytes);

    expect(terminalAt(0).written).toEqual([bytes]);

    detach?.();
    destroy();
  });
});

describe("InteractiveTerminalSession suspension", () => {
  it("stays disconnected after stop until started again", () => {
    const { session, sandbox, recording, destroy } = setup();

    session.arm();
    const detach = session.attachment(surfaceNode(800));
    connect(recording.calls[0]);

    session.stop();
    expect(recording.stops.count).toBe(1);
    expect(session.connection).toBe("idle");

    sandbox.state = "Stopped";
    flushSync();
    sandbox.state = "Running";
    flushSync();
    session.arm();
    expect(recording.calls).toHaveLength(1);

    session.start();
    expect(recording.calls).toHaveLength(2);
    expect(session.connection).toBe("connecting");

    detach?.();
    destroy();
  });

  it("stops a retrying transport once the sandbox is no longer running", () => {
    const { session, sandbox, recording, destroy } = setup();

    session.arm();
    const detach = session.attachment(surfaceNode(800));
    recording.calls[0]?.onRetrying();
    expect(session.connection).toBe("retrying");

    sandbox.state = "Stopping";
    flushSync();
    expect(recording.stops.count).toBe(1);
    expect(session.connection).toBe("idle");

    detach?.();
    destroy();
  });

  it("drops buffered output on reset", () => {
    vi.useFakeTimers();
    xterm.holdWrites = true;
    const { session, recording, destroy } = setup();

    session.arm();
    const detach = session.attachment(surfaceNode(800));
    const [options] = recording.calls;
    options?.onOutput(new Uint8Array(4 * 1024 * 1024));
    options?.onOutput(new Uint8Array([104, 105]));
    expect(terminalAt(0).written).toHaveLength(1);

    session.stop();
    for (const done of terminalAt(0).heldWrites) done();
    vi.advanceTimersByTime(100);

    expect(terminalAt(0).written).toHaveLength(1);

    detach?.();
    destroy();
  });
});

describe("InteractiveTerminalSession input", () => {
  it("sends typed input as UTF-8 frames", () => {
    const { session, recording, destroy } = setup();

    session.arm();
    const detach = session.attachment(surfaceNode(800));
    const write = connect(recording.calls[0]);
    terminalAt(0).input("ls\r");

    expect(write).toHaveBeenCalledWith(encodeInput("ls\r"));

    detach?.();
    destroy();
  });

  it("turns the next printable key into a control character with sticky Ctrl", () => {
    const { session, recording, destroy } = setup();

    session.arm();
    const detach = session.attachment(surfaceNode(800));
    const write = connect(recording.calls[0]);
    session.toggleStickyCtrl();
    expect(session.stickyCtrl).toBe(true);

    const handled = terminalAt(0).keyHandler?.(new KeyboardEvent("keydown", { key: "c" }));

    expect(handled).toBe(false);
    expect(write).toHaveBeenCalledWith(encodeInput("\x03"));
    expect(session.stickyCtrl).toBe(false);

    session.toggleStickyCtrl();
    terminalAt(0).input("d");
    expect(write).toHaveBeenLastCalledWith(encodeInput("\x04"));

    detach?.();
    destroy();
  });

  it("lets the panel shortcuts reach the document", () => {
    const { session, destroy } = setup();
    const detach = session.attachment(surfaceNode(800));
    const shortcut = new KeyboardEvent("keydown", { ctrlKey: true, code: "Backquote" });

    expect(terminalAt(0).keyHandler?.(shortcut)).toBe(false);
    expect(terminalAt(0).keyHandler?.(new KeyboardEvent("keydown", { key: "a" }))).toBe(true);

    detach?.();
    destroy();
  });

  it("focuses once the tab is active", () => {
    const { session, destroy } = setup();
    const detach = session.attachment(surfaceNode(800));

    session.focus();
    expect(terminalAt(0).focusCount).toBe(0);

    session.setActive(true);
    expect(terminalAt(0).focusCount).toBe(1);

    detach?.();
    destroy();
  });
});
