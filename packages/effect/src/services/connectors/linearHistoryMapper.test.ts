import { describe, expect, it } from "vitest";
import { appUrl } from "#utils/appUrl";
import { mapLinearIssueHistory } from "./linearHistoryMapper";

const decisionLink = `${appUrl}/circles/product/conversation/post-1`;

const issue = {
  id: "issue_1",
  identifier: "ABC-123",
  title: "Connector memories",
  description: `Read Linear issues into memory. ${decisionLink}`,
  url: "https://linear.app/reintersect/issue/ABC-123",
  createdAt: "2026-09-16T10:00:00.000Z",
  updatedAt: "2026-09-17T10:00:00.000Z",
  creator: { name: "Bruno St John", email: "bruno@reintersect.com" },
  assignee: { name: "Fabia", email: "fabia@reintersect.com" },
  priority: 3,
  team: { id: "team_1", key: "ABC" },
  state: { name: "Done", type: "completed", color: "#5e6ad2" },
  labels: { nodes: [{ name: "memory" }] },
  comments: {
    nodes: [
      {
        body: "Backfilling ninety days of history.",
        createdAt: "2026-09-16T12:00:00.000Z",
        user: { name: "Fabia", email: "fabia@reintersect.com" },
      },
    ],
  },
};

describe("mapLinearIssueHistory", () => {
  it("maps an issue and its comments into one imported event", () => {
    const mapped = mapLinearIssueHistory(issue);

    expect(mapped.provider).toBe("linear");
    expect(mapped.externalRef).toBe("linear:issue:ABC-123");
    expect(mapped.eventId).toBe("backfill:2026-09-17T10:00:00.000Z");
    expect(mapped.action).toBe("imported");
    expect(mapped.title).toBe("Connector memories");
    expect(mapped.author).toStrictEqual({
      email: "bruno@reintersect.com",
      name: "Bruno St John",
    });
    expect(mapped.comments).toStrictEqual([
      {
        author: { email: "fabia@reintersect.com", name: "Fabia" },
        body: "Backfilling ninety days of history.",
        createdAt: "2026-09-16T12:00:00.000Z",
      },
    ]);
    expect(mapped.reintersectLinks).toStrictEqual([decisionLink]);
    expect(mapped.linear).toStrictEqual({
      issueId: "issue_1",
      teamId: "team_1",
      identifier: "ABC-123",
      labels: ["memory"],
      state: "Done",
      stateType: "completed",
      stateColor: "#5e6ad2",
      teamKey: "ABC",
      priority: 3,
      assigneeName: "Fabia",
    });
  });

  it("drops comments with an empty body and keeps a missing description empty", () => {
    const mapped = mapLinearIssueHistory({
      ...issue,
      description: null,
      creator: null,
      comments: {
        nodes: [
          { body: "   ", createdAt: "2026-09-16T12:00:00.000Z", user: null },
          { body: "Kept.", createdAt: "2026-09-16T13:00:00.000Z", user: null },
        ],
      },
    });

    expect(mapped.body).toBe("");
    expect(mapped.author).toStrictEqual({});
    expect(mapped.comments).toStrictEqual([
      { author: {}, body: "Kept.", createdAt: "2026-09-16T13:00:00.000Z" },
    ]);
    expect(mapped.reintersectLinks).toStrictEqual([]);
  });

  it("leaves the state colour out when Linear does not paint it as hex", () => {
    const mapped = mapLinearIssueHistory({
      ...issue,
      state: { name: "Done", type: "completed", color: "indigo" },
    });

    expect(mapped.linear).toStrictEqual({
      issueId: "issue_1",
      teamId: "team_1",
      identifier: "ABC-123",
      labels: ["memory"],
      state: "Done",
      stateType: "completed",
      teamKey: "ABC",
      priority: 3,
      assigneeName: "Fabia",
    });
  });

  it("marks a replayed application comment as a bot comment and keeps the body link", () => {
    const mapped = mapLinearIssueHistory({
      ...issue,
      comments: {
        nodes: [
          {
            id: "comment_9",
            body: `**Reintersect context**\n\n- Thread: [Settled](${decisionLink})`,
            createdAt: "2026-09-16T12:00:00.000Z",
            botActor: { name: "Reintersect Staging", type: "app" },
          },
        ],
      },
    });

    expect(mapped.comments[0]).toMatchObject({
      bot: true,
      botName: "Reintersect Staging",
      id: "comment_9",
      links: [decisionLink],
    });
    expect(mapped.bodyLinks).toStrictEqual([decisionLink]);
  });
});
