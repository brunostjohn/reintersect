import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import ExecuteKickoffRowPlayground from "./ExecuteKickoffRowPlayground.svelte";

type PlaygroundProps = Parameters<typeof render<typeof ExecuteKickoffRowPlayground>>[1];

const header = () => document.querySelector("[data-execute-kickoff] > div > p")?.textContent ?? "";

const renderCard = (props: PlaygroundProps = {}) => render(ExecuteKickoffRowPlayground, props);

afterEach(cleanup);

describe("ExecuteKickoffRow", () => {
  it("shows who executed the conversation, the model it started with and their note", () => {
    renderCard();

    expect(header()).toMatch(/Bruno St John\s+executed this conversation\s+·/u);
    expect(screen.getByText("Claude Code")).toBeTruthy();
    expect(screen.getByText("Opus 5.5")).toBeTruthy();
    expect(screen.getByText("High")).toBeTruthy();
    expect(
      screen.getByText(
        "Fix the blank agent chats and open a draft PR once the e2e suite is green.",
      ),
    ).toBeTruthy();
  });

  it("links the reply a run started from and names its author from the reader's side", async () => {
    renderCard({ source: "reply", requester: "self" });

    const link = await screen.findByRole("link", { name: "Ada's reply" });

    expect(header()).toMatch(/You\s+executed/u);
    expect(link.getAttribute("href")).toContain("reply-story");

    cleanup();
    renderCard({ source: "reply", replyAuthor: "requester" });
    expect(await screen.findByRole("link", { name: "their reply" })).toBeTruthy();

    cleanup();
    renderCard({ source: "reply", replyAuthor: "viewer" });
    expect(await screen.findByRole("link", { name: "your reply" })).toBeTruthy();
  });

  it("links the call moment a run started from to the call transcript", async () => {
    renderCard({ source: "call" });

    const link = await screen.findByRole("link", { name: "a moment from the call, 4:12 to 5:12" });

    expect(link.getAttribute("href")).toBe(
      "/circles/engineering/conversation/post-story/call/call-story/summary?pane=transcript",
    );
  });

  it("names the reply without a link until its source loads", () => {
    renderCard({ source: "reply", zeroState: "loading" });

    expect(screen.queryByRole("link", { name: /reply/u })).toBeNull();
    expect(screen.getByText("a reply")).toBeTruthy();
  });

  it("reads an older run's model from its first reply and covers a requester who left", () => {
    renderCard({ recordedModel: false, requester: "former" });

    expect(header()).toMatch(/A former member\s+executed/u);
    expect(screen.getByText("Fable 5.1")).toBeTruthy();
    expect(screen.getByText("Medium")).toBeTruthy();
  });
});
