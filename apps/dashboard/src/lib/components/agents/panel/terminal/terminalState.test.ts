import type { TerminalViewInput } from "./terminalState";
import type { TerminalSandboxInput } from "./types.ts";
import { describe, expect, it } from "vitest";
import { deriveTerminalView } from "./terminalState";

const running: TerminalSandboxInput = {
  kind: "row",
  state: "Running",
  wakeFailedAt: null,
  leaseCommittedAt: 1,
};
const stopped: TerminalSandboxInput = {
  kind: "row",
  state: "Stopped",
  wakeFailedAt: null,
  leaseCommittedAt: 1,
};

const view = (overrides: Partial<TerminalViewInput>) =>
  deriveTerminalView({
    sandbox: running,
    connection: "connected",
    closeReason: null,
    exitCode: null,
    wake: "idle",
    noun: "agent",
    ...overrides,
  });

describe("deriveTerminalView sandbox states", () => {
  it("renders nothing while the sandbox is loading", () => {
    expect(view({ sandbox: { kind: "loading" } })).toEqual({ tag: "loading", showTerminal: false });
  });

  it("explains that there is no sandbox yet with the agent noun", () => {
    expect(view({ sandbox: { kind: "none" }, noun: "teammate" })).toMatchObject({
      tag: "no_sandbox",
      title: "No sandbox yet",
      body: "The shell opens once the teammate has a sandbox for this conversation.",
      showTerminal: false,
    });
  });

  it("treats a provisioning row that never committed a lease as no sandbox", () => {
    expect(
      view({
        sandbox: { kind: "row", state: "Provisioning", wakeFailedAt: null, leaseCommittedAt: null },
      }),
    ).toMatchObject({ tag: "no_sandbox", title: "No sandbox yet", showTerminal: false });
  });

  it("shows provisioning as working", () => {
    expect(
      view({
        sandbox: { kind: "row", state: "Provisioning", wakeFailedAt: null, leaseCommittedAt: 1 },
      }),
    ).toMatchObject({ tag: "provisioning", title: "Setting up the sandbox…", working: true });
  });

  it("offers to wake a stopped sandbox", () => {
    expect(view({ sandbox: stopped })).toMatchObject({
      tag: "stopped",
      title: "Sandbox is asleep",
      body: "Wake it to open a shell. Files and history are kept.",
      action: { label: "Wake sandbox", kind: "wake" },
      showTerminal: false,
    });
  });

  it("shows waking while the request is in flight or awaiting the row", () => {
    expect(view({ sandbox: stopped, wake: "requesting" })).toMatchObject({
      tag: "waking",
      title: "Waking the sandbox…",
      working: true,
    });
    expect(view({ sandbox: stopped, wake: "waking" })).toMatchObject({
      tag: "waking",
    });
  });

  it("offers a retry after a failed wake", () => {
    expect(view({ sandbox: stopped, wake: "failed" })).toMatchObject({
      tag: "wake_failed",
      body: "Couldn't wake the sandbox.",
      action: { label: "Try again", kind: "wake" },
    });
  });

  it("shows a failed wake recorded by the server", () => {
    expect(
      view({ sandbox: { kind: "row", state: "Stopped", wakeFailedAt: 20, leaseCommittedAt: 1 } }),
    ).toMatchObject({
      tag: "wake_failed",
      action: { label: "Try again", kind: "wake" },
    });
  });

  it("shows waking over a stale failure while a new wake is in flight", () => {
    const failed: TerminalSandboxInput = {
      kind: "row",
      state: "Stopped",
      wakeFailedAt: 20,
      leaseCommittedAt: 1,
    };

    expect(view({ sandbox: failed, wake: "requesting" })).toMatchObject({
      tag: "waking",
    });
    expect(view({ sandbox: failed, wake: "waking" })).toMatchObject({ tag: "waking" });
  });

  it("shows stopping", () => {
    expect(
      view({
        sandbox: { kind: "row", state: "Stopping", wakeFailedAt: null, leaseCommittedAt: 1 },
      }),
    ).toMatchObject({
      tag: "stopping",
      title: "Sandbox is stopping…",
      body: "You can wake it again once it has stopped.",
    });
  });

  it("explains an expired sandbox with the agent noun", () => {
    expect(
      view({ sandbox: { kind: "row", state: "Expired", wakeFailedAt: null, leaseCommittedAt: 1 } }),
    ).toMatchObject({
      tag: "expired",
      title: "Sandbox expired",
      body: "Ask the agent for a new task and a fresh sandbox appears.",
    });
  });
});

describe("deriveTerminalView connection states", () => {
  it("shows a bare terminal before the socket is ready", () => {
    expect(view({ connection: "idle" })).toEqual({ tag: "connecting", showTerminal: true });
    expect(view({ connection: "connecting" })).toMatchObject({ tag: "connecting" });
  });

  it("shows only the terminal when connected", () => {
    expect(view({ connection: "connected" })).toEqual({ tag: "connected", showTerminal: true });
  });

  it("shows a bare terminal while retrying", () => {
    expect(view({ connection: "retrying" })).toEqual({ tag: "retrying", showTerminal: true });
  });

  it("offers a reconnect once retries are exhausted", () => {
    expect(view({ connection: "exhausted" })).toMatchObject({
      tag: "disconnected",
      statusLine: "Couldn't reconnect.",
      action: { label: "Reconnect", kind: "reconnect" },
    });
  });

  it("reports the exit code and offers a restart", () => {
    expect(view({ connection: "closed", closeReason: "exit", exitCode: 1 })).toMatchObject({
      tag: "exited",
      statusLine: "Shell exited (code 1).",
      action: { label: "Restart shell", kind: "restart" },
    });
    expect(view({ connection: "closed", closeReason: "exit", exitCode: null })).toMatchObject({
      statusLine: "Shell exited.",
    });
  });

  it("offers a new shell after the sandbox session changed", () => {
    expect(view({ connection: "closed", closeReason: "session_changed" })).toMatchObject({
      tag: "session_changed",
      statusLine: "The sandbox restarted, so this shell ended.",
      action: { label: "Open a new shell", kind: "reopen" },
    });
  });

  it("explains that the sandbox is going to sleep after the lease was lost", () => {
    expect(view({ connection: "closed", closeReason: "lease_lost" })).toMatchObject({
      tag: "lease_lost",
      statusLine: "The sandbox is going to sleep.",
      action: { label: "Reconnect", kind: "reconnect" },
    });
  });

  it("explains a capacity close and offers a reconnect", () => {
    expect(view({ connection: "closed", closeReason: "capacity" })).toMatchObject({
      tag: "capacity",
      statusLine: "Too many terminals are open for this conversation.",
      action: { label: "Reconnect", kind: "reconnect" },
    });
  });

  it.each(["tab_closed", "superseded"] as const)("explains a %s close", (closeReason) => {
    expect(view({ connection: "closed", closeReason })).toMatchObject({
      tag: "closed_elsewhere",
      statusLine: "This shell was closed elsewhere.",
      action: { label: "Reconnect", kind: "reconnect" },
    });
  });

  it("keeps retrying when the relay says not running but Zero says running", () => {
    expect(view({ connection: "closed", closeReason: "sandbox_not_running" })).toMatchObject({
      tag: "retrying",
    });
  });

  it.each(["protocol", "idle", "upstream_unavailable", "transient"] as const)(
    "treats a %s close as disconnected",
    (closeReason) => {
      expect(view({ connection: "closed", closeReason })).toMatchObject({ tag: "disconnected" });
    },
  );

  it("lets the sandbox row win over connection state", () => {
    expect(view({ sandbox: stopped, connection: "connected" })).toMatchObject({ tag: "stopped" });
  });
});
