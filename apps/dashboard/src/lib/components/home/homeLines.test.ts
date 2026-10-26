import type { HomeBriefEvent } from "@reintersect/effect/schema";
import { describe, expect, it } from "vitest";
import {
  activitySubjectHref,
  briefGroupsOf,
  briefSentencesOf,
  homeCirclesOf,
  homeLineFaces,
  sinceLineOf,
} from "./homeLines";

const BACKEND = { id: "circle-backend", name: "Backend", emoji: "🛠️", slug: "backend" };

const CIRCLES = homeCirclesOf([BACKEND, null, undefined]);

const SENTENCES = [
  {
    id: "s-agent",
    section: "agents",
    text: "Claude Code finished “Chunked Slack imports”.",
    sure: true,
    citations: [{ kind: "agentChat", id: "chat-1", messageId: null, circleId: null }],
    participantIds: [],
    messageCount: 2,
    messageIds: ["event-1", "event-2"],
    agentKind: "claudeCode",
  },
  {
    id: "s-decided",
    section: "decided",
    text: "Ada made “Rate limits” a decision.",
    sure: false,
    citations: [
      { kind: "conversation", id: "post-1", messageId: "reply-1", circleId: "circle-backend" },
    ],
    participantIds: ["member-ada", "member-mira"],
    messageCount: 7,
    messageIds: ["message-1", "message-2"],
    agentKind: null,
  },
];

describe("briefSentencesOf", () => {
  it("drops a brief whose sentences don't decode", () => {
    expect(briefSentencesOf([{ id: "broken" }])).toStrictEqual([]);
    expect(briefSentencesOf(SENTENCES)).toHaveLength(2);
  });
});

describe("briefGroupsOf", () => {
  it("groups lines by section in brief order and links each to Activity", () => {
    const groups = briefGroupsOf(briefSentencesOf(SENTENCES), CIRCLES);

    expect(groups.map(({ section }) => section)).toStrictEqual(["agents", "decided"]);
    expect(groups[1]?.lines[0]).toMatchObject({
      sure: false,
      subjectKind: "conversation",
      phase: "decided",
      circle: BACKEND,
      href: activitySubjectHref({ kind: "conversation", id: "post-1" }),
      target: { kind: "activity", subjectKey: "conversation:post-1" },
    });
  });

  it("carries the people, the messages and the agent behind each line", () => {
    const groups = briefGroupsOf(briefSentencesOf(SENTENCES), CIRCLES);

    expect(groups[0]?.lines[0]).toMatchObject({
      agentKind: "claudeCode",
      participantIds: [],
      messageCount: 2,
      messageIds: ["event-1", "event-2"],
    });
    expect(groups[1]?.lines[0]).toMatchObject({
      agentKind: null,
      participantIds: ["member-ada", "member-mira"],
      messageCount: 7,
    });
  });

  it("encodes the subject key into the Activity link", () => {
    expect(activitySubjectHref({ kind: "agentChat", id: "chat-1" })).toBe(
      "/activity?subject=agentChat%3Achat-1&from=home_brief",
    );
  });

  it("points the Activity link at the cited occurrence", () => {
    expect(
      activitySubjectHref({
        kind: "conversation",
        id: "post-1",
        focus: { _tag: "occurrence", occurrenceKey: "status:change-1:agreed" },
      }),
    ).toBe(
      "/activity?subject=conversation%3Apost-1&focus=o%3A%3Astatus%3Achange-1%3Aagreed&from=home_brief",
    );
    expect(activitySubjectHref({ kind: "call", id: "call-1", focus: null })).toBe(
      "/activity?subject=call%3Acall-1&from=home_brief",
    );
  });
});

describe("sinceLineOf", () => {
  const moved: HomeBriefEvent = {
    _tag: "moved",
    id: "change-1",
    title: "Webhook retries",
    circleId: "circle-backend",
    circleName: "Backend",
    at: 1,
    postId: "post-2",
    phase: "doing",
    messageId: null,
    participantIds: ["member-ada"],
    messageCount: 3,
    messageIds: ["message-7", "message-8", "message-9"],
    agentKind: null,
  };

  it("links a moved conversation into its circle", () => {
    expect(sinceLineOf(moved, CIRCLES)).toMatchObject({
      subjectKind: "conversation",
      phase: "doing",
      href: "/circles/backend/conversation/post-2",
      target: { kind: "conversation", teamId: "circle-backend", postId: "post-2" },
    });
  });

  it("has no link when the circle is unknown", () => {
    expect(sinceLineOf({ ...moved, circleId: "circle-gone" }, CIRCLES)).toMatchObject({
      href: null,
      target: null,
    });
  });

  it("links an agent run to its chat", () => {
    const run: HomeBriefEvent = {
      _tag: "agentRun",
      id: "chat-1",
      conversationId: "chat-1",
      title: "Chunked Slack imports",
      circleId: null,
      circleName: null,
      agentKind: "claudeCode",
      at: 1,
      outcome: "finished",
      outcomeLine: null,
      participantIds: [],
      messageCount: 1,
      messageIds: ["event-9"],
    };

    expect(sinceLineOf(run, CIRCLES)).toMatchObject({
      subjectKind: "agentChat",
      href: "/agents/chat-1",
      target: { kind: "agent", conversationId: "chat-1" },
      agentKind: "claudeCode",
      messageIds: ["event-9"],
    });
  });
});

describe("homeLineFaces", () => {
  const VIEWER = "member-kai";

  it("leaves your own face off an agent run line and keeps everyone else's", () => {
    expect(
      homeLineFaces(
        { subjectKind: "agentChat", participantIds: ["member-maya", VIEWER, "member-ada"] },
        VIEWER,
      ),
    ).toStrictEqual(["member-maya", "member-ada"]);
    expect(
      homeLineFaces({ subjectKind: "agentChat", participantIds: [VIEWER] }, VIEWER),
    ).toStrictEqual([]);
  });

  it("keeps your face on lines about people", () => {
    expect(
      homeLineFaces(
        { subjectKind: "conversation", participantIds: [VIEWER, "member-ada"] },
        VIEWER,
      ),
    ).toStrictEqual([VIEWER, "member-ada"]);
    expect(homeLineFaces({ subjectKind: "call", participantIds: [VIEWER] }, VIEWER)).toStrictEqual([
      VIEWER,
    ]);
  });

  it("keeps every face on an agent run line when the viewer is unknown", () => {
    expect(
      homeLineFaces({ subjectKind: "agentChat", participantIds: ["member-maya"] }, undefined),
    ).toStrictEqual(["member-maya"]);
  });
});
