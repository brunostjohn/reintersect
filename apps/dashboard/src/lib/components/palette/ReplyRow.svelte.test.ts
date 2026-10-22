import type { ReplySearchResult } from "$lib/search/types";
import { m } from "@reintersect/copy/messages";
import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAgentNoun } from "$lib/preferences";
import { resultKey } from "$lib/search/types";
import ReplyRowHarness from "./ReplyRowHarness.test.svelte";

vi.mock("$lib/prefetches/usePostPrefetch.svelte", () => ({
  usePostPrefetchIntent: () => ({ intent: () => undefined }),
}));

vi.mock("$lib/components/zero", () => ({ useZeroQuery: () => ({ current: undefined }) }));

const MEMBER_REPLY: ReplySearchResult = {
  key: resultKey("reply", "reply-1"),
  kind: "reply",
  id: "reply-1",
  title: "The deploy gate moved to Thursday.",
  context: "Launch",
  teamId: "circle-1",
  postId: "post-1",
  postTitle: "Launch plan",
  chat: false,
  circleSlug: "launch",
  circleEmoji: null,
  circleName: "Launch",
  author: { kind: "member", name: "Ada Lovelace", avatarUrl: null },
};

const APP_REPLY: ReplySearchResult = {
  ...MEMBER_REPLY,
  author: { kind: "app", name: "Alerts", avatarUrl: null },
};

const AGENT_REPLY: ReplySearchResult = {
  ...MEMBER_REPLY,
  author: { kind: "agent", name: "Reintersect", avatarUrl: null },
};

const markOf = (container: HTMLElement) => container.querySelector('svg[viewBox="0 0 342 369"]');

afterEach(cleanup);

describe("ReplyRow", () => {
  it("replaces the unloaded author's avatar skeleton when the author arrives", async () => {
    const { container, rerender } = render(ReplyRowHarness, {
      result: { ...MEMBER_REPLY, author: null },
    });

    expect(container.querySelector(".shimmer-block")).not.toBeNull();

    await rerender({ result: MEMBER_REPLY });

    expect(container.querySelector(".shimmer-block")).toBeNull();
    expect(container.textContent).toContain("Ada Lovelace");
  });

  it("draws the mark, not an image, for an agent author", () => {
    const { container } = render(ReplyRowHarness, { result: AGENT_REPLY });

    expect(markOf(container)).not.toBeNull();
    expect(container.querySelector("img")).toBeNull();
  });

  it("links to no profile for an agent author", () => {
    const { container } = render(ReplyRowHarness, { result: AGENT_REPLY });

    expect(container.querySelector("a")).toBeNull();
  });

  it("shows the agent chip where an app gets the App chip", () => {
    const agent = render(ReplyRowHarness, { result: AGENT_REPLY });

    expect(agent.container.textContent).toContain("Reintersect");
    expect(agent.getByRole("img", { name: useAgentNoun().title })).toBeTruthy();
    expect(agent.container.textContent).not.toContain(m.circles_apps_app_chip());

    cleanup();

    const app = render(ReplyRowHarness, { result: APP_REPLY });

    expect(app.container.textContent).toContain(m.circles_apps_app_chip());
    expect(markOf(app.container)).toBeNull();
  });

  it("leaves the conversation title out for a chat message that isn't filed yet", () => {
    const { container } = render(ReplyRowHarness, {
      result: { ...MEMBER_REPLY, postId: undefined, postTitle: undefined, chat: true },
    });

    expect(container.textContent).toContain("Ada Lovelace");
    expect(container.textContent).not.toContain("·");
    expect(container.textContent).not.toContain("Launch plan");
  });

  it("shows no chip and no mark for a member author", () => {
    const { container } = render(ReplyRowHarness, { result: MEMBER_REPLY });

    expect(container.textContent).not.toContain(m.circles_apps_app_chip());
    expect(markOf(container)).toBeNull();
  });
});
