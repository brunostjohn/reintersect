import { describe, expect, it } from "@effect/vitest";
import { Effect, Either, Schema } from "effect";
import { WebhookPayload } from "#schema/linear/index";

const decode = Schema.decodeUnknownEither(WebhookPayload);

const issueCreated = {
  action: "create",
  createdAt: "2026-08-14T12:00:00.000Z",
  organizationId: "org-1",
  type: "Issue",
  url: "https://linear.app/reintersect/issue/REI-1",
  webhookId: "webhook-1",
  webhookTimestamp: 1_786_800_000_000,
  actor: {
    id: "user-1",
    name: "Bruno St John",
    email: "bruno@reintersect.com",
    type: "user",
    url: "https://linear.app/reintersect/profiles/bruno",
  },
  data: {
    id: "issue-1",
    createdAt: "2026-08-14T12:00:00.000Z",
    updatedAt: "2026-08-14T12:00:00.000Z",
    identifier: "REI-1",
    number: 1,
    title: "Webhook receivers",
    priority: 2,
    priorityLabel: "High",
    prioritySortOrder: 1,
    sortOrder: 1,
    labelIds: ["label-1"],
    labels: [{ id: "label-1", name: "backend", color: "#000000" }],
    previousIdentifiers: [],
    subscriberIds: ["user-1"],
    reactionData: {},
    stateId: "state-1",
    state: { id: "state-1", name: "Todo", color: "#111111", type: "unstarted" },
    teamId: "team-1",
    url: "https://linear.app/reintersect/issue/REI-1",
  },
};

describe("Linear.WebhookPayload", () => {
  it.effect("decodes an issue creation into the discriminated Issue variant", () =>
    Effect.gen(function* () {
      const decoded = yield* Schema.decodeUnknown(WebhookPayload)(issueCreated);

      if ("_tag" in decoded || decoded.type !== "Issue") {
        throw new Error(`Expected an Issue, got ${decoded.type}`);
      }

      expect(decoded.createdAt).toBeInstanceOf(Date);
      expect(decoded.data.identifier).toBe("REI-1");
      expect(decoded.data.labels[0]?.name).toBe("backend");
    }),
  );

  it("accepts an unmodelled field Linear adds to an entity", () => {
    const withExtra = {
      ...issueCreated,
      data: { ...issueCreated.data, somethingLinearAddedLater: true },
    };

    expect(Either.isRight(decode(withExtra))).toBe(true);
  });

  it("rejects an entity field whose type changed", () => {
    const wrongType = { ...issueCreated, data: { ...issueCreated.data, number: "one" } };

    expect(Either.isLeft(decode(wrongType))).toBe(true);
  });

  it("rejects an entity payload that is missing a required field", () => {
    const { title: _title, ...withoutTitle } = issueCreated.data;

    expect(Either.isLeft(decode({ ...issueCreated, data: withoutTitle }))).toBe(true);
  });

  it("keeps a type Linear has not published yet as an ignored event", () => {
    const decoded = decode({ ...issueCreated, type: "Release" });

    expect(Either.getOrThrow(decoded)).toStrictEqual({
      _tag: "ignoredLinearEvent",
      action: "create",
      type: "Release",
    });
  });

  it("does not let a malformed entity match a different variant", () => {
    const brokenIssue = { ...issueCreated, data: { ...issueCreated.data, number: "one" } };

    expect(Either.isLeft(decode(brokenIssue))).toBe(true);
    expect(Either.isLeft(decode({ ...brokenIssue, type: "Comment" }))).toBe(true);
  });
});
