import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { CodingToolPart, CommandOutput } from "./codingActivity";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
import CommandActivity from "./CommandActivity.svelte";
import CommandActivityDetailHarness from "./CommandActivityDetailHarness.test.svelte";

vi.mock("$lib/components/agents/parts/TerminalOutput.svelte", () => ({
  default: () => undefined,
}));

class EventSourceMock {
  static instances: EventSourceMock[] = [];

  close = vi.fn();
  onmessage?: (event: MessageEvent<string>) => void;

  constructor() {
    EventSourceMock.instances.push(this);
  }
}

const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 404 })));

const CONVERSATION_ID = "conversation-1";

const commandPart = (fields: Partial<CommandOutput>) =>
  ({
    type: "tool-RunCommand",
    state: "output-available",
    toolCallId: "toolu_bash",
    input: { command: "pnpm test" },
    output: {
      commandId: "toolu_bash",
      command: "pnpm test",
      status: "completed",
      startedAt: "2026-09-30T12:00:00.000Z",
      finishedAt: "2026-09-30T12:00:04.000Z",
      exitCode: 0,
      output: "4 passed",
      ...fields,
    },
  }) satisfies CodingToolPart;

const renderCommand = (fields: Partial<CommandOutput>) =>
  render(CommandActivity, {
    props: {
      part: commandPart(fields),
      partIndex: 0,
      isLast: true,
      shimmer: false,
      conversationId: CONVERSATION_ID,
    },
  });

const zeroContext = () =>
  new Map<unknown, unknown>([
    [
      ZERO_CONTEXT_KEY,
      {
        clientID: "test",
        context: { memberId: "member-1", orgId: "organization-1", userId: "user-1" },
        current: {},
        destroyView: vi.fn(),
        materialize: () => ({
          current: undefined,
          details: { type: "complete" },
          destroy: vi.fn(),
          updateTTL: vi.fn(),
        }),
      },
    ],
  ]);

beforeEach(() => {
  EventSourceMock.instances.length = 0;
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("EventSource", EventSourceMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("CommandActivity for a detached command", () => {
  it("shows the saved result without asking the server for output", async () => {
    const { container } = renderCommand({ detached: true });

    await fireEvent.click(screen.getByRole("button", { name: "Ran pnpm test in 4s." }));

    expect(container.querySelector('[data-command-status="completed"]')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(EventSourceMock.instances).toHaveLength(0);
  });

  it("hides stop and input instead of offering controls that cannot reach it", async () => {
    renderCommand({ detached: true, status: "running", finishedAt: undefined });

    await fireEvent.click(screen.getByRole("button", { name: /Running pnpm test/ }));

    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Send input" })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(EventSourceMock.instances).toHaveLength(0);
  });

  it("keeps the live stream and controls for a command it can reach", async () => {
    renderCommand({ status: "running", finishedAt: undefined });

    await fireEvent.click(screen.getByRole("button", { name: /Running pnpm test/ }));

    expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send input" })).toBeTruthy();
    expect(EventSourceMock.instances).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalled();
  });

  it("leaves the duration out when the command was never timed", async () => {
    const epoch = new Date(0).toISOString();
    const { container } = renderCommand({ detached: true, startedAt: epoch, finishedAt: epoch });

    await fireEvent.click(screen.getByRole("button", { name: "Ran pnpm test." }));

    const header = container.querySelector("[data-command-id] .tabular-nums");

    expect(header?.textContent?.trim()).toBe("");
  });

  it("reads the detached flag from the item detail when the preview leaves it out", async () => {
    const running = { status: "running", finishedAt: undefined } satisfies Partial<CommandOutput>;

    render(CommandActivityDetailHarness, {
      props: {
        part: commandPart(running),
        detail: commandPart({ ...running, detached: true }) as unknown as TranscriptPart,
        conversationId: CONVERSATION_ID,
      },
      context: zeroContext(),
    });

    await fireEvent.click(screen.getByRole("button", { name: /Running pnpm test/ }));

    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Send input" })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(EventSourceMock.instances).toHaveLength(0);
  });
});
