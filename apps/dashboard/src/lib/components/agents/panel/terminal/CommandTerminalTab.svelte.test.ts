import type { CommandTerminalTransport } from "./types.ts";
import { cleanup, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CommandTerminalTabHarness from "./CommandTerminalTabHarness.test.svelte";

const xterm = vi.hoisted(() => ({ focus: vi.fn() }));

vi.mock("@xterm/xterm", () => {
  class Terminal {
    cols = 80;
    rows = 24;
    modes = { applicationCursorKeysMode: false };
    options: Record<string, unknown>;

    constructor(options: Record<string, unknown>) {
      this.options = { ...options };
    }

    attachCustomKeyEventHandler() {}

    loadAddon() {}

    open() {}

    onData() {
      return { dispose: () => undefined };
    }

    onBinary() {
      return { dispose: () => undefined };
    }

    onResize() {
      return { dispose: () => undefined };
    }

    write(_data: unknown, done?: () => void) {
      done?.();
    }

    input() {}

    focus() {
      xterm.focus();
    }

    dispose() {}
  }

  return { Terminal };
});

vi.mock("./commandTerminalConnection", () => ({ liveCommandTerminalTransport: vi.fn() }));

vi.mock("svelte-sonner", () => ({ toast: vi.fn() }));

const transport: CommandTerminalTransport = () => ({
  follow: () => undefined,
  write: () => undefined,
  stop: () => undefined,
});

const onPhone = () =>
  vi.mocked(window.matchMedia).mockImplementation((query: string) => ({
    matches: query.includes("max-width: 767px"),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));

const settle = async () => {
  await tick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await tick();
};

beforeEach(() => {
  cleanup();
  xterm.focus.mockReset();
  vi.stubGlobal(
    "ResizeObserver",
    class FakeResizeObserver {
      observe() {}
      disconnect() {}
    },
  );
  onPhone();
});

describe("CommandTerminalTab", () => {
  it("gives a writer on a phone the key bar while the command runs", async () => {
    render(CommandTerminalTabHarness, { props: { canWrite: true, transport } });
    await settle();

    expect(screen.getByRole("application", { name: "Terminal python3" })).toBeTruthy();
    expect(screen.getByRole("toolbar", { name: "Terminal keys" })).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows a read-only viewer the output with no key bar", async () => {
    render(CommandTerminalTabHarness, { props: { canWrite: false, transport } });
    await settle();

    expect(screen.getByRole("application", { name: "Terminal python3" })).toBeTruthy();
    expect(screen.queryByRole("toolbar", { name: "Terminal keys" })).toBeNull();
    expect(screen.getByRole("status").textContent?.trim()).toBe(
      "View only. You need edit access to type here.",
    );
  });

  it("keeps a finished command readable with its exit status and no input", async () => {
    render(CommandTerminalTabHarness, {
      props: { canWrite: true, state: "Failed", exitCode: 2, transport },
    });
    await settle();

    expect(screen.getByRole("application", { name: "Terminal python3" })).toBeTruthy();
    expect(screen.queryByRole("toolbar", { name: "Terminal keys" })).toBeNull();
    expect(screen.getByRole("status").textContent?.trim()).toBe("Command failed (code 2).");
  });

  it("takes focus when it opens because someone asked to attach to the command", async () => {
    render(CommandTerminalTabHarness, {
      props: { canWrite: true, transport, claimFocus: () => true },
    });
    await settle();

    expect(xterm.focus).toHaveBeenCalledOnce();
  });

  it("leaves focus alone when it mounts without a focus request", async () => {
    render(CommandTerminalTabHarness, { props: { canWrite: true, transport } });
    await settle();

    expect(xterm.focus).not.toHaveBeenCalled();
  });

  it("shows the missing state when the command row is gone", async () => {
    render(CommandTerminalTabHarness, { props: { canWrite: true, state: "missing", transport } });
    await settle();

    expect(screen.queryByRole("application")).toBeNull();
    expect(screen.getByText("Command not available")).toBeTruthy();
  });
});
