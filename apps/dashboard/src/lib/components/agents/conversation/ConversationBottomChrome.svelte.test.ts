import type { AgentErrorData } from "@reintersect/background-jobs/ai";
import type { ConversationCore } from "./conversationCore.svelte";
import type { TransportError } from "./transportError";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ConversationBottomChrome from "./ConversationBottomChrome.svelte";

const mocks = vi.hoisted(() => ({ capture: vi.fn() }));

class TestResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

const failed = (title: string): AgentErrorData => ({
  kind: "internal",
  phase: "failed",
  provider: null,
  title,
  retryable: true,
});

const renderChrome = (transportError: TransportError | undefined, transportRetryable = true) => {
  const session = { retryTransport: vi.fn(), dismissTransportError: vi.fn() };
  const core = {
    transportError,
    transportRetryable,
    session,
    generation: { isGenerating: false },
    conversationId: "convo-a",
  } as unknown as ConversationCore;

  render(ConversationBottomChrome, {
    props: { core, bottomInset: 0, awayFromBottom: false, onScrollToEnd: () => {} },
  });

  return session;
};

beforeEach(() => {
  cleanup();
  mocks.capture.mockClear();
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
});

describe("ConversationBottomChrome", () => {
  it("renders nothing and reports nothing without a transport error", () => {
    renderChrome(undefined);

    expect(screen.queryByTestId("agent-error-card")).toBeNull();
    expect(mocks.capture).not.toHaveBeenCalled();
  });

  it("offers Dismiss instead of Try again for a rejected send", async () => {
    const session = renderChrome({
      data: failed("Couldn't send that message"),
      reason: "send_rejected",
    });

    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
    await fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(session.dismissTransportError).toHaveBeenCalledOnce();
    expect(session.retryTransport).not.toHaveBeenCalled();
    expect(mocks.capture).not.toHaveBeenCalled();
  });

  it("offers Dismiss when a retry could only clear the card", async () => {
    const session = renderChrome(
      { data: failed("The agent stopped before finishing"), reason: "server" },
      false,
    );

    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
    await fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(session.dismissTransportError).toHaveBeenCalledOnce();
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("agent_transport_error_shown", {
      conversation_id: "convo-a",
      reason: "server",
    });
  });

  it.each(["network", "server", "lost_connection"] as const)(
    "retries a %s failure and reports that the card was shown",
    async (reason) => {
      const session = renderChrome({
        data: failed("Reintersect couldn't reach the agent"),
        reason,
      });

      expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
      await fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
      expect(session.retryTransport).toHaveBeenCalledOnce();
      expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("agent_transport_error_shown", {
        conversation_id: "convo-a",
        reason,
      });
    },
  );

  it("keeps a simulated error out of analytics", () => {
    renderChrome({ data: failed("Simulated"), reason: "simulated" });

    expect(screen.getByRole("button", { name: /Try again/ })).toBeTruthy();
    expect(mocks.capture).not.toHaveBeenCalled();
  });
});
