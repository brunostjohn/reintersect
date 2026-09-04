import { describe, expect, it } from "vitest";
import { commitAttributionProperties } from "./codingCommitAnalytics";

const commit = (email: string, message: string) => ({
  author: { name: "Private name", email, date: "2026-09-04T00:00:00Z" },
  committer: {
    name: "Reintersect Agent",
    email: "agent@reintersect.com",
    date: "2026-09-04T00:00:00Z",
  },
  message,
  entries: [],
});

describe("commitAttributionProperties", () => {
  it("reports aggregate sources and credits without exposing identities or messages", () => {
    const result = commitAttributionProperties([
      commit(
        "123+bob@users.noreply.github.com",
        "fix: private change\n\nCo-authored-by: Reintersect Agent <agent@reintersect.com>\nCo-authored-by: Alice <alice@example.com>",
      ),
      commit(
        "alice@example.com",
        "fix: second change\n\nCo-authored-by: Reintersect Agent <agent@reintersect.com>",
      ),
      commit("123+reintersect-dev[bot]@users.noreply.github.com", "fix: agent commit"),
    ]);

    expect(result).toStrictEqual({
      github_author_commit_count: 1,
      account_author_commit_count: 1,
      agent_author_commit_count: 1,
      co_author_count: 3,
    });
    expect(commitAttributionProperties([])).toStrictEqual({
      github_author_commit_count: 0,
      account_author_commit_count: 0,
      agent_author_commit_count: 0,
      co_author_count: 0,
    });
  });
});
