import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { REINTERSECT_APP_EVENT_TEXT_MAX_LENGTH } from "./eventLimits";
import { ReintersectAppLifecycleDeliverySchema } from "./lifecycle";

const envelope = {
  id: "msg_1",
  timestamp: "2026-10-04T12:00:00.000Z",
  app: { id: "app-id", slug: "deploys", version: 3 },
  install: { id: "install-id", workspaceId: "workspace-id", kind: "workspace" },
  installToken: { token: "reiapp_short", expiresAt: "2026-10-04T13:00:00.000Z" },
  locale: "en",
  timeZone: "UTC",
};

const author = { id: "member-id", kind: "member", memberId: "member-id", displayName: "Ada" };

const authored = {
  circleId: "circle-id",
  circleName: "Launch",
  text: "Load test passed on staging.",
  author,
  url: "https://app.reintersect.com/open/workspace-id/circles/launch/conversation/post-id",
  version: 1,
  createdAt: "2026-10-04T12:00:00.000Z",
};

const decode = Schema.decodeUnknownSync(ReintersectAppLifecycleDeliverySchema);

describe("lifecycle event payloads", () => {
  it("decodes conversation events with author, circle and a link back", () => {
    const post = decode({
      ...envelope,
      type: "post.created",
      data: { post: { id: "post-id", title: "Launch plan", ...authored } },
    });
    const reply = decode({
      ...envelope,
      type: "reply.created",
      data: {
        reply: {
          id: "reply-id",
          conversationId: "post-id",
          conversationTitle: "Launch plan",
          parentReplyId: null,
          ...authored,
        },
      },
    });
    const mentioned = decode({
      ...envelope,
      type: "app.mentioned",
      data: {
        message: { id: "reply-id", conversationId: "post-id", replyId: "reply-id", ...authored },
      },
    });

    expect(post.type === "post.created" && post.data.post.author).toEqual(author);
    expect(reply.type === "reply.created" && reply.data.reply.createdAt).toEqual(
      new Date(authored.createdAt),
    );
    expect(mentioned.type === "app.mentioned" && mentioned.data.message.replyId).toBe("reply-id");
  });

  it("decodes decision and recap events and keeps author kinds open", () => {
    const decision = decode({
      ...envelope,
      type: "decision.updated",
      data: {
        decision: {
          id: "decision-id",
          conversationId: "post-id",
          circleId: "circle-id",
          circleName: "Launch",
          title: "Ship v2 on Friday",
          summary: "Moved to Friday.",
          url: "http://localhost:5173/open/workspace-id/circles/launch/conversation/post-id",
          version: 2,
          publishedAt: "2026-10-04T12:00:00.000Z",
        },
      },
    });
    const recap = decode({
      ...envelope,
      type: "call.recapReady",
      data: {
        call: {
          id: "call-id",
          conversationId: "post-id",
          circleId: "circle-id",
          circleName: "Launch",
          title: "Launch review",
          recap: "Agreed to ship v2.",
          url: "https://app.reintersect.com/call",
          version: 3,
          startedAt: null,
          endedAt: "2026-10-04T12:40:00.000Z",
        },
      },
    });
    const robot = decode({
      ...envelope,
      type: "post.created",
      data: {
        post: {
          id: "post-id",
          title: "",
          ...authored,
          author: { ...author, kind: "robot", memberId: null },
        },
      },
    });

    expect(decision.type === "decision.updated" && decision.data.decision.version).toBe(2);
    expect(recap.type === "call.recapReady" && recap.data.call.startedAt).toBeNull();
    expect(robot.type === "post.created" && robot.data.post.author.kind).toBe("robot");
  });

  it("caps projected text and rejects document-shaped payloads", () => {
    const post = (text: unknown) => ({
      ...envelope,
      type: "post.created",
      data: { post: { id: "post-id", title: "Launch", ...authored, text } },
    });

    expect(() => decode(post("x".repeat(REINTERSECT_APP_EVENT_TEXT_MAX_LENGTH)))).not.toThrow();
    expect(() => decode(post("x".repeat(REINTERSECT_APP_EVENT_TEXT_MAX_LENGTH + 1)))).toThrow();
    expect(() => decode(post({ type: "doc", content: [] }))).toThrow();
  });

  it("decodes the structure Reintersect derives from chat and keeps its literals open", () => {
    const filed = decode({
      ...envelope,
      type: "message.filed",
      data: {
        messageId: "message-id",
        circleId: "circle-id",
        conversationId: null,
        previousConversationId: "post-id",
        conversationTitle: null,
        filing: "corrected",
      },
    });
    const updated = decode({
      ...envelope,
      type: "conversation.updated",
      data: {
        conversationId: "post-id",
        circleId: "circle-id",
        title: "Pricing page launch",
        line: null,
        status: { phase: "waiting", label: null },
        waitingOn: [{ memberId: "member-id", name: "Ada" }],
        changed: ["status", "waitingOn", "owner"],
        source: "machine",
        revision: 4,
      },
    });
    const agreed = decode({
      ...envelope,
      type: "conversation.agreed",
      data: {
        conversationId: "post-id",
        circleId: "circle-id",
        statement: "Ship the pricing page on Thursday.",
        sourceMessageIds: ["message-id"],
        source: "person",
        revision: 4,
      },
    });

    expect(filed.type === "message.filed" && filed.data.previousConversationId).toBe("post-id");
    expect(updated.type === "conversation.updated" && updated.data.changed).toEqual([
      "status",
      "waitingOn",
      "owner",
    ]);
    expect(agreed.type === "conversation.agreed" && agreed.data.sourceMessageIds).toEqual([
      "message-id",
    ]);
    expect(() =>
      decode({
        ...envelope,
        type: "conversation.agreed",
        data: {
          conversationId: "post-id",
          circleId: "circle-id",
          statement: "Ship it",
          sourceMessageIds: [],
          source: "machine",
        },
      }),
    ).toThrow();
  });

  it("names the widened access categories and keeps unknown ones open", () => {
    const reconsent = decode({
      ...envelope,
      type: "app.reconsentRequired",
      data: {
        currentVersion: 1,
        pendingVersion: 2,
        addedScopes: [],
        addedHosts: [],
        addedEvents: [],
        widened: ["message_actions", "mcp", "calendars"],
      },
    });

    expect(reconsent.type === "app.reconsentRequired" && reconsent.data.widened).toEqual([
      "message_actions",
      "mcp",
      "calendars",
    ]);
    expect(() =>
      decode({
        ...envelope,
        type: "app.reconsentRequired",
        data: {
          currentVersion: 1,
          pendingVersion: 2,
          addedScopes: [],
          addedHosts: [],
          addedEvents: [],
        },
      }),
    ).toThrow();
  });
});
