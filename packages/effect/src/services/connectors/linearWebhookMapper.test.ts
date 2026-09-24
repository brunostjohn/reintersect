import type { WebhookPayload as LinearWebhookPayload } from "#schema/linear/index";
import { Option, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { WebhookPayload } from "#schema/linear/index";
import { appUrl } from "#utils/appUrl";
import { mapLinearConnectorEvent } from "./linearWebhookMapper";

const decodePayload = Schema.decodeUnknownSync(WebhookPayload);

const memoryEvent = (payload: LinearWebhookPayload) => {
  const mapped = Option.getOrThrow(mapLinearConnectorEvent(payload));

  if ("_tag" in mapped) throw new Error(`Expected a memory event, got ${mapped._tag}`);

  return mapped;
};

const decisionLink = `${appUrl}/circles/product/conversation/post-1`;

const team = { id: "team_1", key: "ABC", name: "Platform" };

const issueData = {
  createdAt: "2026-09-16T10:00:00.000Z",
  id: "issue_1",
  identifier: "ABC-123",
  labelIds: ["label_1"],
  labels: [{ color: "#000", id: "label_1", name: "memory" }],
  number: 123,
  previousIdentifiers: [],
  priority: 2,
  priorityLabel: "High",
  prioritySortOrder: 1,
  reactionData: {},
  sortOrder: 1,
  state: { color: "#fff", id: "state_1", name: "In Progress", type: "started" },
  stateId: "state_1",
  subscriberIds: [],
  team,
  teamId: team.id,
  title: "Connector memories",
  updatedAt: "2026-09-17T10:00:00.000Z",
  url: "https://linear.app/reintersect/issue/ABC-123/connector-memories",
  description: "Read Linear issues into memory.",
  creator: {
    avatarUrl: "https://linear.app/avatars/bruno.png",
    email: "bruno@reintersect.com",
    id: "user_1",
    name: "Bruno St John",
    url: "https://linear.app/reintersect/profiles/bruno",
  },
  assignee: {
    email: "fabia@reintersect.com",
    id: "user_2",
    name: "Fabia",
    url: "https://linear.app/reintersect/profiles/fabia",
  },
};

const envelope = {
  createdAt: "2026-09-17T10:00:00.000Z",
  organizationId: "linear_org_1",
  webhookId: "hook_1",
  webhookTimestamp: 1_789_000_000_000,
};

const issueEvent = (action: string, description = issueData.description) =>
  decodePayload({ ...envelope, action, type: "Issue", data: { ...issueData, description } });

const commentEvent = (action: string, body = "Shipping this behind the extras flag.") =>
  decodePayload({
    ...envelope,
    action,
    type: "Comment",
    data: {
      body,
      createdAt: "2026-09-17T11:00:00.000Z",
      id: "comment_1",
      reactionData: {},
      updatedAt: "2026-09-17T11:00:00.000Z",
      issue: {
        id: issueData.id,
        identifier: issueData.identifier,
        team,
        teamId: team.id,
        title: issueData.title,
        url: issueData.url,
      },
      user: {
        email: "fabia@reintersect.com",
        id: "user_2",
        name: "Fabia",
        url: "https://linear.app/reintersect/profiles/fabia",
      },
    },
  });

describe("mapLinearConnectorEvent", () => {
  it("maps a created issue", () => {
    const mapped = memoryEvent(issueEvent("create"));

    expect(mapped.externalRef).toBe("linear:issue:ABC-123");
    expect(mapped.eventId).toBe("created");
    expect(mapped.action).toBe("created");
    expect(mapped.title).toBe("Connector memories");
    expect(mapped.body).toBe("Read Linear issues into memory.");
    expect(mapped.author).toStrictEqual({
      email: "bruno@reintersect.com",
      name: "Bruno St John",
      avatarUrl: "https://linear.app/avatars/bruno.png",
    });
    expect(mapped.reintersectLinks).toStrictEqual([]);
    expect(mapped.linear).toStrictEqual({
      issueId: "issue_1",
      teamId: "team_1",
      identifier: "ABC-123",
      priority: 2,
      labels: ["memory"],
      state: "In Progress",
      stateType: "started",
      stateColor: "#fff",
      teamKey: "ABC",
      assigneeName: "Fabia",
    });
  });

  it("keys an updated issue by the update it carries", () => {
    const mapped = memoryEvent(issueEvent("update"));

    expect(mapped.eventId).toBe("updated:2026-09-17T10:00:00.000Z");
    expect(mapped.action).toBe("updated");
  });

  it("maps a created comment onto its issue", () => {
    const mapped = memoryEvent(commentEvent("create"));

    expect(mapped.externalRef).toBe("linear:issue:ABC-123");
    expect(mapped.eventId).toBe("comment:comment_1");
    expect(mapped.action).toBe("commented");
    expect(mapped.title).toBe("Connector memories");
    expect(mapped.body).toBe("");
    expect(mapped.linear).toStrictEqual({
      issueId: "issue_1",
      teamId: "team_1",
      identifier: "ABC-123",
    });
    expect(mapped.comments).toStrictEqual([
      {
        author: { email: "fabia@reintersect.com", name: "Fabia" },
        body: "Shipping this behind the extras flag.",
        createdAt: "2026-09-17T11:00:00.000Z",
        id: "comment_1",
      },
    ]);
  });

  it("maps an edited comment under its own event id", () => {
    const mapped = memoryEvent(commentEvent("update", `Same call as ${decisionLink}`));

    expect(mapped.eventId).toBe("comment:comment_1:updated:2026-09-17T11:00:00.000Z");
    expect(mapped.action).toBe("commented");
    expect(mapped.comments[0]?.body).toBe(`Same call as ${decisionLink}`);
    expect(mapped.reintersectLinks).toStrictEqual([decisionLink]);
  });

  it("collects the Reintersect links of the description and the comment body", () => {
    const issue = memoryEvent(issueEvent("create", `Follows ${decisionLink}.`));

    expect(issue.reintersectLinks).toStrictEqual([decisionLink]);

    const comment = memoryEvent(commentEvent("create", `Same call as ${decisionLink}`));

    expect(comment.reintersectLinks).toStrictEqual([decisionLink]);
  });

  it("turns a removed issue into a resource removal", () => {
    expect(mapLinearConnectorEvent(issueEvent("remove"))).toStrictEqual(
      Option.some({
        _tag: "connectorResourceRemoved",
        provider: "linear",
        externalRef: "linear:issue:ABC-123",
        eventId: "removed",
      }),
    );
  });

  it("ignores the actions and types it does not read", () => {
    expect(mapLinearConnectorEvent(issueEvent("restore"))).toStrictEqual(Option.none());
    expect(mapLinearConnectorEvent(commentEvent("remove"))).toStrictEqual(Option.none());
    expect(
      mapLinearConnectorEvent(
        decodePayload({ ...envelope, action: "create", type: "Release", data: { id: "rel_1" } }),
      ),
    ).toStrictEqual(Option.none());
  });
  it("marks a comment any Reintersect application stage wrote as a bot comment", () => {
    const mapped = memoryEvent(
      decodePayload({
        ...envelope,
        action: "create",
        type: "Comment",
        actor: { id: "oauth_1", name: "Reintersect", type: "app" },
        data: {
          body: `**Reintersect context**\n\n- Thread: [Settled](${decisionLink})`,
          botActor: "Reintersect",
          createdAt: "2026-09-17T11:00:00.000Z",
          id: "comment_2",
          reactionData: {},
          updatedAt: "2026-09-17T11:00:00.000Z",
          issue: {
            id: issueData.id,
            identifier: issueData.identifier,
            team,
            teamId: team.id,
            title: issueData.title,
            url: issueData.url,
          },
        },
      }),
    );

    expect(mapped.comments[0]).toMatchObject({
      bot: true,
      botName: "Reintersect",
      id: "comment_2",
      links: [decisionLink],
    });
    expect(mapped.bodyLinks).toStrictEqual([]);
  });

  it("marks an application comment a bot comment even without a botActor", () => {
    const mapped = memoryEvent(
      decodePayload({
        ...envelope,
        action: "create",
        type: "Comment",
        actor: { id: "oauth_1", name: "Reintersect Staging", type: "app" },
        data: {
          body: `Settled in ${decisionLink}`,
          createdAt: "2026-09-17T11:00:00.000Z",
          id: "comment_3",
          reactionData: {},
          updatedAt: "2026-09-17T11:00:00.000Z",
          issue: {
            id: issueData.id,
            identifier: issueData.identifier,
            team,
            teamId: team.id,
            title: issueData.title,
            url: issueData.url,
          },
        },
      }),
    );

    expect(mapped.comments[0]).toMatchObject({ bot: true, botName: "Reintersect Staging" });
  });

  it("marks an archived issue and leaves a live one alone", () => {
    expect(memoryEvent(issueEvent("update")).archived).toBe(false);
    expect(
      memoryEvent(
        decodePayload({
          ...envelope,
          action: "update",
          type: "Issue",
          data: { ...issueData, archivedAt: "2026-09-18T10:00:00.000Z" },
        }),
      ).archived,
    ).toBe(true);
    expect(
      memoryEvent(
        decodePayload({
          ...envelope,
          action: "update",
          type: "Issue",
          data: { ...issueData, trashed: true },
        }),
      ).archived,
    ).toBe(true);
  });

  it("marks an archived comment", () => {
    const mapped = memoryEvent(
      decodePayload({
        ...envelope,
        action: "update",
        type: "Comment",
        data: {
          body: `Settled in ${decisionLink}`,
          archivedAt: "2026-09-18T10:00:00.000Z",
          createdAt: "2026-09-17T11:00:00.000Z",
          id: "comment_4",
          reactionData: {},
          updatedAt: "2026-09-18T10:00:00.000Z",
          issue: {
            id: issueData.id,
            identifier: issueData.identifier,
            team,
            teamId: team.id,
            title: issueData.title,
            url: issueData.url,
          },
        },
      }),
    );

    expect(mapped.archived).toBe(true);
  });
});
