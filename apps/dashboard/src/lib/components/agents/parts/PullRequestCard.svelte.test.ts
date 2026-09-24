import type { PullRequestOutput, PullRequestStatusOutput } from "./codingActivity";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import PullRequestCard from "./PullRequestCard.svelte";

const APP_AVATAR = "https://avatars.githubusercontent.com/in/515151?v=4";

const pullRequest = (author?: PullRequestOutput["author"]): PullRequestOutput => ({
  repository: "reintersect/reintersect",
  number: 1427,
  title: "Rework the agents cat easter egg",
  url: "https://github.com/reintersect/reintersect/pull/1427",
  draft: true,
  branch: "reintersect/agents-cat-easter-egg",
  author,
  status: "created",
});

const status = (author?: PullRequestStatusOutput["author"]): PullRequestStatusOutput => ({
  repository: "reintersect/reintersect",
  number: 1427,
  title: "Rework the agents cat easter egg",
  url: "https://github.com/reintersect/reintersect/pull/1427",
  state: "open",
  draft: true,
  branch: "reintersect/agents-cat-easter-egg",
  author,
  localHeadPublished: true,
  checks: { available: true, total: 2, success: 2, failure: 0, pending: 0, failing: [] },
  reviews: { approved: 0, changesRequested: 0, commented: 0, latest: [] },
  reviewComments: { count: 0, truncated: false },
});

afterEach(cleanup);

describe("PullRequestCard", () => {
  it("shows the app's picture and labels it Reintersect", () => {
    const { container } = render(PullRequestCard, {
      pullRequest: pullRequest({
        login: "reintersect[bot]",
        name: "Reintersect",
        avatarUrl: APP_AVATAR,
      }),
    });

    expect(container.querySelector("[data-avatar-image]")?.getAttribute("src")).toBe(APP_AVATAR);
    expect(screen.getByRole("img", { name: "Reintersect" })).not.toBeNull();
  });

  it("shows the picture of whoever opened a checked pull request", () => {
    const { container } = render(PullRequestCard, {
      status: status({
        login: "octocat",
        name: "octocat",
        avatarUrl: "https://avatars.githubusercontent.com/u/4?v=4",
      }),
    });

    expect(container.querySelector("[data-avatar-image]")?.getAttribute("src")).toBe(
      "https://avatars.githubusercontent.com/u/4?v=4",
    );
    expect(screen.getByRole("img", { name: "octocat" })).not.toBeNull();
  });

  it("keeps the initial when the author carries no picture", () => {
    const { container } = render(PullRequestCard, {
      pullRequest: pullRequest({ login: "reintersect[bot]", name: "Reintersect" }),
    });

    expect(container.querySelector("[data-avatar-image]")).toBeNull();
    expect(container.querySelector("[data-avatar-fallback]")?.textContent?.trim()).toBe("R");
  });

  it("renders no avatar for an older pull request without an author", () => {
    const { container } = render(PullRequestCard, { pullRequest: pullRequest() });

    expect(container.querySelector("[data-avatar-root]")).toBeNull();
    expect(screen.getByRole("link").getAttribute("href")).toBe(
      "https://github.com/reintersect/reintersect/pull/1427",
    );
  });
});
