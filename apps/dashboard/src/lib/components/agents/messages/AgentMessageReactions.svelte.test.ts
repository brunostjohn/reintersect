import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AgentMessageReactionsTestHost from "$lib/components/agents/messages/AgentMessageReactionsTestHost.svelte";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";

const mutate = vi.fn(() => ({
  client: Promise.resolve({ type: "success" as const }),
  server: Promise.resolve({ type: "success" as const }),
}));

vi.mock("$lib/components/zero", () => ({ useZero: () => ({ mutate }) }));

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

interface ReactionFixture {
  id: string;
  emoji: string;
  member: { id: string; user: { id: string; firstName: string; lastName: string } };
}

const reaction = (id: string, emoji: string, userId: string): ReactionFixture => ({
  id,
  emoji,
  member: { id: `member-${userId}`, user: { id: userId, firstName: "Test", lastName: userId } },
});

const renderReactions = (props: Record<string, unknown>) =>
  render(AgentMessageReactionsTestHost, {
    props: {
      messageId: "message-1",
      conversationId: "convo-1",
      enabled: true,
      live: true,
      ...props,
    },
    context: new Map([
      [AUTH_CTX_KEY, { memberId: "member-me", orgId: "org-1", userId: "user-me" }],
    ]),
  });

beforeEach(() => {
  cleanup();
  mutate.mockClear();
});

describe("AgentMessageReactions", () => {
  it("groups reactions by emoji with counts and offers the inline picker", () => {
    renderReactions({
      reactions: [
        reaction("r1", "🎉", "user-a"),
        reaction("r2", "🎉", "user-b"),
        reaction("r3", "❤️", "user-a"),
      ],
    });

    expect(
      screen.getByRole("button", { name: /Add 🎉 reaction. 2 people have reacted./ }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Add ❤️ reaction. 1 person has reacted./ }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add reaction" })).toBeTruthy();
  });

  it("adds my reaction when I click a chip I have not reacted with", async () => {
    renderReactions({ reactions: [reaction("r1", "🎉", "user-a")] });

    await fireEvent.click(screen.getByRole("button", { name: /Add 🎉 reaction./ }));

    expect(mutate).toHaveBeenCalledWith({
      mutator: "ai.addMessageReaction",
      args: expect.objectContaining({
        conversationId: "convo-1",
        messageId: "message-1",
        emoji: "🎉",
      }),
    });
  });

  it("removes my own reaction when I click its chip", async () => {
    renderReactions({ reactions: [reaction("r1", "🎉", "user-me")] });

    await fireEvent.click(screen.getByRole("button", { name: /Remove 🎉 reaction./ }));

    expect(mutate).toHaveBeenCalledWith({
      mutator: "ai.removeMessageReaction",
      args: { conversationId: "convo-1", messageId: "message-1", emoji: "🎉" },
    });
  });

  it("freezes pills when disabled: no picker, no adding, own removal still works", async () => {
    renderReactions({
      enabled: false,
      reactions: [reaction("r1", "🎉", "user-a"), reaction("r2", "❤️", "user-me")],
    });

    expect(screen.queryByRole("button", { name: "Add reaction" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Add 🎉 reaction./ })).toBeNull();

    const frozenChip = screen.getByRole("button", { name: /🎉 reaction./ });

    expect(frozenChip.getAttribute("aria-disabled")).toBe("true");

    await fireEvent.click(frozenChip);

    expect(mutate).not.toHaveBeenCalled();

    await fireEvent.click(screen.getByRole("button", { name: /Remove ❤️ reaction./ }));

    expect(mutate).toHaveBeenCalledWith({
      mutator: "ai.removeMessageReaction",
      args: { conversationId: "convo-1", messageId: "message-1", emoji: "❤️" },
    });
  });

  it("renders nothing on desktop when there are no reactions", () => {
    const { container } = renderReactions({ reactions: [] });

    expect(container.querySelector("button")).toBeNull();
  });
});
