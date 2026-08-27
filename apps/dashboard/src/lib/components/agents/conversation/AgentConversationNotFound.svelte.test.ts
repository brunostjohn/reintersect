import { render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AgentConversationNotFound from "$lib/components/agents/conversation/AgentConversationNotFound.svelte";
import { useAgentNoun } from "$lib/preferences";

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

const replayWrites = () => {
  vi.mocked(localStorage.getItem).mockImplementation(
    (key) =>
      [...vi.mocked(localStorage.setItem).mock.calls]
        .reverse()
        .find(([storedKey]) => storedKey === key)?.[1] ?? null,
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  replayWrites();
});

describe("AgentConversationNotFound", () => {
  it("renders the not-found copy with a link back to agents", () => {
    render(AgentConversationNotFound);

    expect(screen.getByText("Conversation not found")).not.toBeNull();
    expect(screen.getByText("It may have been deleted, or the link may be wrong.")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Back to agents" }).getAttribute("href")).toBe(
      "/agents",
    );
  });

  it("relabels itself when the terminology preference changes, leaving the route alone", () => {
    const agentNoun = useAgentNoun();
    agentNoun.bindUser("user_not_found_relabel");

    render(AgentConversationNotFound);
    const link = screen.getByRole("link", { name: "Back to agents" });

    agentNoun.set("clanker");
    flushSync();

    expect(link.textContent?.trim()).toBe("Back to clankers");
    expect(link.getAttribute("href")).toBe("/agents");
  });
});
