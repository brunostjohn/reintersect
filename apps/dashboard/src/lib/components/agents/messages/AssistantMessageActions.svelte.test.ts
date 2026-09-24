import type { Chat } from "@ai-sdk/svelte";
import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ComponentProps } from "svelte";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AssistantMessageActions from "$lib/components/agents/messages/AssistantMessageActions.svelte";

vi.mock("$lib/components/zero", () => ({ useZero: () => ({ mutate: vi.fn() }) }));

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  useIsPhone: () => ({ current: false }),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    ai: {
      addMessageReaction: (args: unknown) => ({ mutator: "ai.addMessageReaction", args }),
      removeMessageReaction: (args: unknown) => ({ mutator: "ai.removeMessageReaction", args }),
    },
  },
}));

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

const placeholderMessage = {
  id: "assistant-3",
  role: "assistant",
  parts: [{ type: "step-start" }],
} as unknown as AgentUIMessage;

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

interface RenderActionsOptions {
  message?: AgentUIMessage;
  meta?: Record<string, unknown>;
  isLastMessage?: boolean;
  isLastAssistantMessage?: boolean;
  turnSettled?: boolean;
  latestTurnCompacted?: boolean;
  onRegenerate?: (assistantMessageId: string) => void;
  conversationId?: string;
  reactionsEnabled?: boolean;
}

const renderActions = ({
  message = failedMessage,
  meta,
  isLastMessage = true,
  isLastAssistantMessage = true,
  turnSettled = true,
  latestTurnCompacted = false,
  onRegenerate = vi.fn(),
  conversationId,
  reactionsEnabled = false,
}: RenderActionsOptions) =>
  render(AssistantMessageActions, {
    props: {
      core: {
        session: { chat: readyChat },
        tail: {
          lastRenderedMessage: isLastMessage ? message : undefined,
          lastAssistantMessageId: isLastAssistantMessage ? message.id : undefined,
        },
        turnSettled,
        latestTurnCompacted,
        feedbackApi,
        turnRewrite: { regenerate: onRegenerate },
        conversationId,
        reactionsEnabled,
      },
      message,
      meta,
    } as unknown as ComponentProps<typeof AssistantMessageActions>,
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

  it("withholds regenerate once the turn sits behind a compaction checkpoint", () => {
    renderActions({ latestTurnCompacted: true });

    expect(screen.queryByRole("button", { name: "Regenerate" })).toBeNull();
    expect(screen.getByRole("button", { name: "Copy" })).toBeTruthy();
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

  it("holds the dislike until the reason panel closes, and keeps the row visible meanwhile", async () => {
    const { container } = renderActions({ isLastMessage: false, isLastAssistantMessage: false });

    await fireEvent.click(screen.getByRole("button", { name: "Dislike" }));

    expect(await screen.findByLabelText("Feedback reason")).toBeTruthy();
    expect(feedbackApi.set).not.toHaveBeenCalled();
    expect(container.firstElementChild?.className).toContain("opacity-100");

    await fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(feedbackApi.set).toHaveBeenCalledTimes(1);
    expect(feedbackApi.set).toHaveBeenCalledWith(
      expect.objectContaining({ rating: "Down", reason: null }),
    );
  });
});

describe("AssistantMessageActions add-reaction trigger", () => {
  const reactionProps = {
    reactionsEnabled: true,
    conversationId: "convo-1",
    meta: { createdAt: 0, eventId: "event-1", sortPath: "event-1" },
  };

  it("offers add-reaction when the conversation is shared and the message has no reactions", () => {
    renderActions(reactionProps);

    expect(screen.getByRole("button", { name: "Add reaction" })).toBeTruthy();
  });

  it("yields to the pill row once reactions exist", () => {
    renderActions({
      ...reactionProps,
      meta: { ...reactionProps.meta, reactions: [{ id: "r1", emoji: "🎉" }] },
    });

    expect(screen.queryByRole("button", { name: "Add reaction" })).toBeNull();
  });

  it("hides add-reaction when the conversation is not shared", () => {
    renderActions({ ...reactionProps, reactionsEnabled: false });

    expect(screen.queryByRole("button", { name: "Add reaction" })).toBeNull();
  });

  it("wears the same square hover as the other message actions", () => {
    renderActions(reactionProps);

    const addReaction = screen.getByRole("button", { name: "Add reaction" });

    expect(addReaction.className).not.toContain("rounded-full");
    expect(addReaction.className).toBe(screen.getByRole("button", { name: "Copy" }).className);
  });
});

describe("AssistantMessageActions on touch", () => {
  it("keeps the actions visible where hover does not exist", () => {
    const { container } = renderActions({});

    expect(container.firstElementChild?.className).toContain("[@media(hover:none)]:opacity-100");
  });

  it("stays suppressed on a placeholder row where hover does not exist", () => {
    const { container } = renderActions({ message: placeholderMessage });

    expect(container.firstElementChild?.className).toContain("[@media(hover:none)]:opacity-0");
  });
});
