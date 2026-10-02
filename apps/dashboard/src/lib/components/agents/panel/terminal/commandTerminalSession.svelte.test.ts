import type {
  CommandTerminalCommand,
  CommandTerminalTransport,
  CommandTerminalTransportOptions,
} from "./types.ts";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COMMAND_TERMINAL_DIMENSIONS,
  CommandTerminalSession,
} from "./commandTerminalSession.svelte";

interface FakeTerminalHandle {
  cols: number;
  rows: number;
  options: Record<string, unknown>;
  written: Array<Uint8Array | string>;
  input: (data: string) => void;
}

const xterm = vi.hoisted(() => ({ terminals: [] as FakeTerminalHandle[] }));

vi.mock("@xterm/xterm", () => {
  class Terminal {
    cols: number;
    rows: number;
    element: HTMLElement | undefined;
    modes = { applicationCursorKeysMode: false };
    options: Record<string, unknown>;
    written: Array<Uint8Array | string> = [];
    #dataListeners: Array<(data: string) => void> = [];

    constructor(options: Record<string, unknown>) {
      this.options = { ...options };
      this.cols = Number(options.cols ?? 80);
      this.rows = Number(options.rows ?? 24);
      xterm.terminals.push(this);
    }

    attachCustomKeyEventHandler() {}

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

    onResize() {
      return { dispose: () => undefined };
    }

    write(data: Uint8Array | string, done?: () => void) {
      this.written.push(data);
      done?.();
    }

    input(data: string) {
      if (this.options.disableStdin === true) return;
      for (const listener of this.#dataListeners) listener(data);
    }

    focus() {}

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

const RUNNING: CommandTerminalCommand = {
  state: "Running",
  exitCode: null,
  interactive: true,
  outputCursor: 120,
};

const recordingTransport = () => {
  const opened: CommandTerminalTransportOptions[] = [];
  const follows: number[] = [];
  const writes: string[] = [];
  const stops = { count: 0 };
  const transport: CommandTerminalTransport = (options) => {
    opened.push(options);

    return {
      follow: (cursor) => {
        follows.push(cursor);
      },
      write: (input) => {
        writes.push(input);
      },
      stop: () => {
        stops.count += 1;
      },
    };
  };

  return { opened, follows, writes, stops, transport };
};

const setup = (options: { command?: CommandTerminalCommand; canWrite?: boolean } = {}) => {
  const inputs = $state({
    command: options.command ?? RUNNING,
    canWrite: options.canWrite ?? true,
  });
  const recording = recordingTransport();
  const sessions: CommandTerminalSession[] = [];
  const destroy = $effect.root(() => {
    sessions.push(
      new CommandTerminalSession({
        target: () => ({ conversationId: "conversation-1", commandId: "command-1" }),
        command: () => inputs.command,
        canWrite: () => inputs.canWrite,
        transport: recording.transport,
      }),
    );
  });
  flushSync();

  const [session] = sessions;
  if (!session) throw new Error("session was not created");

  const detach = session.attachment(document.createElement("div"));
  const terminal = xterm.terminals.at(-1);
  if (!terminal) throw new Error("terminal was not created");

  return { session, inputs, recording, terminal, detach, destroy };
};

const decoded = (written: ReadonlyArray<Uint8Array | string>) =>
  written.map((chunk) => (typeof chunk === "string" ? chunk : new TextDecoder().decode(chunk)));

beforeEach(() => {
  xterm.terminals.length = 0;
  vi.stubGlobal(
    "ResizeObserver",
    class FakeResizeObserver {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("CommandTerminalSession output", () => {
  it("opens a fixed-size terminal that replays the command from the start", () => {
    const { recording, terminal, destroy } = setup();

    expect({ cols: terminal.cols, rows: terminal.rows }).toStrictEqual(COMMAND_TERMINAL_DIMENSIONS);
    expect(recording.opened).toHaveLength(1);
    expect(recording.opened[0]).toMatchObject({
      conversationId: "conversation-1",
      commandId: "command-1",
    });
    expect(recording.follows).toStrictEqual([120]);

    recording.opened[0]?.onOutput(">>> print(1)\r\n1\r\n");

    expect(decoded(terminal.written)).toStrictEqual([">>> print(1)\r\n1\r\n"]);
    destroy();
  });

  it("follows the output cursor as the command writes more", () => {
    const { inputs, recording, destroy } = setup();

    inputs.command = { ...RUNNING, outputCursor: 480 };
    flushSync();
    inputs.command = { ...RUNNING, outputCursor: 480 };
    flushSync();

    expect(recording.follows).toStrictEqual([120, 480]);
    destroy();
  });

  it("shows a missing command and ignores output after it is detached", () => {
    const { session, recording, terminal, detach, destroy } = setup();
    const [options] = recording.opened;

    options?.onMissing();
    expect(session.missing).toBe(true);

    detach?.();
    options?.onOutput("late");

    expect(recording.stops.count).toBe(1);
    expect(terminal.written).toStrictEqual([]);
    destroy();
  });
});

describe("CommandTerminalSession input", () => {
  it("sends keystrokes to the running command, including sticky Ctrl", () => {
    const { session, recording, terminal, destroy } = setup();

    expect(session.acceptsInput).toBe(true);
    expect(terminal.options.disableStdin).toBe(false);

    terminal.input("l");
    terminal.input("s\r");
    session.toggleStickyCtrl();
    session.input("c");

    expect(recording.writes).toStrictEqual(["l", "s\r", "\x03"]);
    destroy();
  });

  it("stops sending input once the command finishes", () => {
    const { session, inputs, recording, terminal, destroy } = setup();

    terminal.input("q");
    inputs.command = { ...RUNNING, state: "Completed", exitCode: 0 };
    flushSync();
    terminal.input("x");
    session.input("\x03");

    expect(session.acceptsInput).toBe(false);
    expect(terminal.options.disableStdin).toBe(true);
    expect(recording.writes).toStrictEqual(["q"]);
    destroy();
  });

  it("gives a read-only viewer no input", () => {
    const { session, recording, terminal, destroy } = setup({ canWrite: false });

    terminal.input("ls\r");
    session.input("\x03");

    expect(session.acceptsInput).toBe(false);
    expect(terminal.options.disableStdin).toBe(true);
    expect(recording.writes).toStrictEqual([]);
    destroy();
  });

  it("gives no input to a command that has no terminal", () => {
    const { session, recording, terminal, destroy } = setup({
      command: { ...RUNNING, interactive: false },
    });

    terminal.input("y");

    expect(session.acceptsInput).toBe(false);
    expect(recording.writes).toStrictEqual([]);
    destroy();
  });
});
