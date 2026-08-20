import type { Chat } from "@ai-sdk/svelte";
import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AssistantMessageActions from "$lib/components/agents/AssistantMessageActions.svelte";

const feedbackApi = {
  clear: vi.fn(() => Promise.resolve()),
  set: vi.fn(() => Promise.resolve()),
};

const failedMessage = {
  id: "assistant-1",
  role: "assistant",
  parts: [
    { type: "step-start" },
    {
      type: "data-agentError",
      id: "agent-error",
      data: {
        kind: "provider-overloaded",
        phase: "failed",
        provider: "AnthropicClaudeCode",
        title: "Anthropic is overloaded",
        retryable: true,
      },
    },
  ],
} as unknown as AgentUIMessage;

const readyChat = { status: "ready" } as unknown as Chat<AgentUIMessage>;

const connectionPrompt = (state: "input-available" | "output-available") =>
  ({
    id: "assistant-2",
    role: "assistant",
    parts: [
      { type: "step-start" },
      {
        type: "tool-createConnection",
        toolCallId: "connect-1",
        state,
        input: { toolkitSlug: "gmail", purpose: "read your mail" },
        ...(state === "output-available" && {
          output: { toolkitSlug: "gmail", outcome: "cancelled" },
        }),
      },
    ],
  }) as unknown as AgentUIMessage;

const renderActions = (props: Record<string, unknown>) =>
  render(AssistantMessageActions, {
    props: {
      message: failedMessage,
      chat: readyChat,
      isLastMessage: true,
      isLastAssistantMessage: true,
      turnSettled: true,
      feedbackApi,
      onRegenerate: vi.fn(),
      ...props,
    },
  });

beforeEach(() => {
  cleanup();
  feedbackApi.clear.mockClear();
  feedbackApi.set.mockClear();
});

describe("AssistantMessageActions", () => {
  it("regenerates the message it belongs to", async () => {
    const onRegenerate = vi.fn();

    renderActions({ onRegenerate });

    await fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));

    expect(onRegenerate).toHaveBeenCalledWith("assistant-1");
  });

  it("stays available on a message that ended in an error", () => {
    renderActions({});

    expect(screen.getByRole("button", { name: "Regenerate" })).toBeTruthy();
  });

  it("offers regenerate only on the last assistant message", () => {
    renderActions({ isLastAssistantMessage: false, isLastMessage: false });

    expect(screen.queryByRole("button", { name: "Regenerate" })).toBeNull();
    expect(screen.getByRole("button", { name: "Copy" })).toBeTruthy();
  });

  it("withholds regenerate until the turn has settled", () => {
    renderActions({ turnSettled: false });

    expect(screen.queryByRole("button", { name: "Regenerate" })).toBeNull();
  });

  it("stays out of the way while a client tool waits on the user", () => {
    const { container } = renderActions({ message: connectionPrompt("input-available") });

    expect(container.firstElementChild?.className).toContain("pointer-events-none");
    expect(container.firstElementChild?.className).toContain("group-hover:opacity-0");
  });

  it("comes back once the user cancels the prompt", () => {
    const { container } = renderActions({ message: connectionPrompt("output-available") });

    expect(container.firstElementChild?.className).not.toContain("pointer-events-none");
    expect(container.firstElementChild?.className).toContain("opacity-100");
  });

  it("records a like against the message", async () => {
    renderActions({});

    await fireEvent.click(screen.getByRole("button", { name: "Like" }));

    expect(feedbackApi.set).toHaveBeenCalledWith(
      expect.objectContaining({
        assistantMessageId: "assistant-1",
        rating: "Up",
        reason: null,
      }),
    );
  });

  it("clears an existing vote when its thumb is pressed again", async () => {
    renderActions({
      meta: {
        createdAt: 0,
        eventId: "event-1",
        feedback: { id: "feedback-1", rating: "Up", reason: null },
        sortPath: "event-1",
      },
    });

    const like = screen.getByRole("button", { name: "Like" });
    expect(like.getAttribute("aria-pressed")).toBe("true");

    await fireEvent.click(like);

    expect(feedbackApi.clear).toHaveBeenCalledWith("feedback-1");
    expect(feedbackApi.set).not.toHaveBeenCalled();
  });

  it("records the dislike immediately, before any reason is given", async () => {
    renderActions({});

    await fireEvent.click(screen.getByRole("button", { name: "Dislike" }));

    expect(feedbackApi.set).toHaveBeenCalledWith(
      expect.objectContaining({ rating: "Down", reason: null }),
    );
  });
});
