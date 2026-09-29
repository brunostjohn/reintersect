import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import AgentReplyChatBlockStoryHost from "./AgentReplyChatBlockStoryHost.svelte";
import {
  CHAT_STORY_ID,
  CHAT_STORY_MESSAGE_COUNT,
  CHAT_STORY_STARTER,
  CHAT_STORY_SUMMARY,
  CHAT_STORY_TITLE,
} from "./chatStoryFixtures";

const capture = vi.hoisted(() => vi.fn());

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$lib/analytics", () => ({ analytics: { capture } }));

const chatCard = () => screen.findByRole("link");

const cardState = () => document.querySelector<HTMLElement>("[data-chat-card-state]");

afterEach(() => {
  cleanup();
  capture.mockReset();
});

describe("AgentReplyChatBlock", () => {
  it("holds the card's height with a skeleton while the chat loads", async () => {
    render(AgentReplyChatBlockStoryHost, { state: "loading" });

    expect(
      await screen.findByRole("status", { name: m.circles_agent_chat_block_loading() }),
    ).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("links the whole card to the chat with its title, starter, count and summary", async () => {
    render(AgentReplyChatBlockStoryHost, { state: "populated" });

    const card = await chatCard();

    expect(card.getAttribute("href")).toBe(`/agents/${CHAT_STORY_ID}`);
    expect(card.dataset.chatCardState).toBe("ready");
    expect(card.textContent).toContain(CHAT_STORY_TITLE);
    expect(card.textContent).toContain(
      m.circles_agent_chat_block_meta({
        name: CHAT_STORY_STARTER,
        count: CHAT_STORY_MESSAGE_COUNT,
      }),
    );
    expect(card.textContent).toContain(CHAT_STORY_SUMMARY);
    expect(card.textContent).toContain(m.common_actions_open());
    expect(
      screen.getByRole("img", {
        name: m.circles_agent_chat_block_faces({
          count: 3,
          names: "Maya Okafor, Theo Martin and Rui Costa",
        }),
      }),
    ).toBeTruthy();
  });

  it("says you started it when the viewer owns the chat", async () => {
    render(AgentReplyChatBlockStoryHost, { state: "populated", viewerMemberId: "member-maya" });

    expect((await chatCard()).textContent).toContain(
      m.circles_agent_chat_block_meta({
        name: m.circles_agent_chat_block_starter_you(),
        count: CHAT_STORY_MESSAGE_COUNT,
      }),
    );
  });

  it("falls back to the title when the chat has no summary yet", async () => {
    render(AgentReplyChatBlockStoryHost, { state: "noSummary" });

    const card = await chatCard();

    expect(card.textContent?.split(CHAT_STORY_TITLE)).toHaveLength(3);
  });

  it("shimmers the summary line while Reintersect replies", async () => {
    render(AgentReplyChatBlockStoryHost, { state: "replying" });

    const card = await chatCard();

    expect(card.dataset.chatCardState).toBe("replying");
    expect(card.textContent).toContain(m.circles_agent_chat_block_replying());
    expect(card.textContent).not.toContain(CHAT_STORY_SUMMARY);
    expect(card.querySelector(".shimmer")).not.toBeNull();
  });

  it("keeps the replying line still while the row is static", async () => {
    render(AgentReplyChatBlockStoryHost, { state: "replying", live: false });

    const card = await chatCard();

    expect(card.textContent).toContain(m.circles_agent_chat_block_replying());
    expect(card.querySelector(".shimmer")).toBeNull();
  });

  it("records the open when the card is clicked", async () => {
    render(AgentReplyChatBlockStoryHost, { state: "populated" });

    const card = await chatCard();
    card.addEventListener("click", (event) => event.preventDefault());
    await fireEvent.click(card);

    expect(capture).toHaveBeenCalledWith("circle_agent_chat_card_opened", {
      conversation_id: CHAT_STORY_ID,
    });
  });

  it("uses one neutral unavailable treatment when the chat is deleted or not shared", async () => {
    render(AgentReplyChatBlockStoryHost, { state: "unavailable" });

    expect(await screen.findByText(m.circles_agent_chat_block_unavailable_title())).toBeTruthy();
    expect(screen.getByText(m.circles_agent_chat_block_unavailable_detail())).toBeTruthy();
    expect(cardState()?.dataset.chatCardState).toBe("unavailable");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows one muted row when the chat cannot be loaded", async () => {
    render(AgentReplyChatBlockStoryHost, { state: "error" });

    expect(await screen.findByText(m.circles_agent_chat_block_error())).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
