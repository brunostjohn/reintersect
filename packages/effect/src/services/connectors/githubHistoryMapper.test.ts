import { describe, expect, it } from "vitest";
import { appUrl } from "#utils/appUrl";
import { mapGithubPullRequestHistory } from "./githubHistoryMapper";

const decisionLink = `${appUrl}/circles/product/conversation/post-1`;

const pullRequest = {
  number: 12,
  title: "Add connector memories",
  body: `Reads pull requests into memory. ${decisionLink}`,
  html_url: "https://github.com/reintersect/reintersect/pull/12",
  created_at: "2026-09-15T10:00:00Z",
  updated_at: "2026-09-17T10:00:00Z",
  merged_at: "2026-09-17T09:00:00Z",
  draft: false,
  user: { login: "brunostjohn", name: "Bruno St John" },
  base: { ref: "dev", repo: { full_name: "reintersect/reintersect" } },
  head: { ref: "connector-memories" },
};

const review = {
  body: "Ship it once the flag is on.",
  state: "APPROVED",
  submitted_at: "2026-09-17T08:30:00Z",
  user: { login: "fabia" },
};

describe("mapGithubPullRequestHistory", () => {
  it("maps a merged pull request and its reviews into one imported event", () => {
    const mapped = mapGithubPullRequestHistory({
      pullRequest,
      reviews: [review],
      repositoryId: "8814",
    });

    expect(mapped.provider).toBe("github");
    expect(mapped.externalRef).toBe("github:pr:reintersect/reintersect#12");
    expect(mapped.eventId).toBe("backfill:2026-09-17T09:00:00Z");
    expect(mapped.action).toBe("imported");
    expect(mapped.title).toBe("Add connector memories");
    expect(mapped.author).toStrictEqual({ login: "brunostjohn", name: "Bruno St John" });
    expect("bot" in mapped).toBe(false);
    expect(mapped.comments).toStrictEqual([
      {
        author: { login: "fabia" },
        body: "Ship it once the flag is on.",
        createdAt: "2026-09-17T08:30:00Z",
      },
    ]);
    expect(mapped.reintersectLinks).toStrictEqual([decisionLink]);
    expect(mapped.github).toStrictEqual({
      repositoryId: "8814",
      repositoryFullName: "reintersect/reintersect",
      number: 12,
      merged: true,
      draft: false,
      baseRef: "dev",
      headRef: "connector-memories",
    });
  });

  it("drops reviews with an empty body and falls back to the update time", () => {
    const mapped = mapGithubPullRequestHistory({
      pullRequest: { ...pullRequest, body: null, merged_at: null, user: null },
      reviews: [
        { ...review, body: null },
        { ...review, body: "  ", submitted_at: null },
        { ...review, body: "Kept.", submitted_at: null },
      ],
      repositoryId: "8814",
    });

    expect(mapped.body).toBe("");
    expect(mapped.author).toStrictEqual({});
    expect(mapped.eventId).toBe("backfill:2026-09-17T10:00:00Z");
    expect(mapped.comments).toStrictEqual([
      { author: { login: "fabia" }, body: "Kept.", createdAt: "2026-09-17T10:00:00Z" },
    ]);
    expect(mapped.reintersectLinks).toStrictEqual([]);
  });

  it("marks a pull request a GitHub App opened and keeps its human reviews", () => {
    const mapped = mapGithubPullRequestHistory({
      pullRequest: { ...pullRequest, user: { login: "graphite-app[bot]", type: "Bot" } },
      reviews: [review],
      repositoryId: "8814",
    });

    expect(mapped).toMatchObject({ bot: true });
    expect(mapped.comments).toStrictEqual([
      {
        author: { login: "fabia" },
        body: "Ship it once the flag is on.",
        createdAt: "2026-09-17T08:30:00Z",
      },
    ]);
  });
});
