import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ComponentProps } from "svelte";
import { cleanup, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import UserMessageActionsTestHost from "$lib/components/agents/messages/UserMessageActionsTestHost.svelte";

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

const userMessage = {
  id: "user-1",
  role: "user",
  parts: [{ type: "data-userContent", data: { type: "doc", content: [] } }],
} as unknown as AgentUIMessage;

interface RenderActionsOptions {
  meta?: Record<string, unknown>;
  conversationId?: string;
  reactionsEnabled?: boolean;
}

const renderActions = ({ meta, conversationId, reactionsEnabled }: RenderActionsOptions) =>
  render(UserMessageActionsTestHost, {
    props: {
      core: { conversationId, reactionsEnabled },
      message: userMessage,
      canEdit: false,
      interactive: true,
      onEdit: vi.fn(),
      meta: meta ?? { createdAt: 0, eventId: "event-1", sortPath: "event-1" },
    } as unknown as ComponentProps<typeof UserMessageActionsTestHost>,
  });

beforeEach(() => {
  cleanup();
});

describe("UserMessageActions add-reaction trigger", () => {
  it("offers add-reaction when the conversation is shared and the message has no reactions", () => {
    renderActions({ reactionsEnabled: true, conversationId: "convo-1" });

    expect(screen.getByRole("button", { name: "Add reaction" })).toBeTruthy();
  });

  it("yields to the pill row once reactions exist", () => {
    renderActions({
      reactionsEnabled: true,
      conversationId: "convo-1",
      meta: {
        createdAt: 0,
        eventId: "event-1",
        sortPath: "event-1",
        reactions: [{ id: "r1", emoji: "🎉" }],
      },
    });

    expect(screen.queryByRole("button", { name: "Add reaction" })).toBeNull();
  });

  it("hides add-reaction when the conversation is not shared", () => {
    renderActions({ conversationId: "convo-1" });

    expect(screen.queryByRole("button", { name: "Add reaction" })).toBeNull();
  });
});

describe("UserMessageActions on touch", () => {
  it("keeps the actions visible where hover does not exist", () => {
    const { container } = renderActions({});

    expect(container.firstElementChild?.className).toContain("[@media(hover:none)]:opacity-100");
  });
});
