/// <reference types="jest" />

import {
  circleViewPath,
  getAgentConversationPermalink,
  getChatMessagePermalink,
  getDmCallPermalink,
  getDmCallRecapPermalink,
  getMessagePermalink,
  getReplyPermalink,
} from "@reintersect/effect/schema/permalinkUrls";
import { DASHBOARD_URL } from "./constants";
import { redirectUrlToRoute, webHandoffUrl } from "./routes";

const ORIGIN = "https://app.reintersect.com";

describe("web link routing", () => {
  it("preserves agent, reply, and video targets", () => {
    expect(redirectUrlToRoute("https://app.reintersect.com/agents/chat-1#agent-message-1")).toEqual(
      {
        pathname: "/agent/[id]",
        params: { id: "chat-1", messageId: "message-1" },
      },
    );
    expect(
      redirectUrlToRoute("/circles/general/conversation/post-1#reply-parent-1-subreply-child-1"),
    ).toEqual({
      pathname: "/conversation/[id]",
      params: { id: "post-1", parentReplyId: "parent-1", replyId: "child-1" },
    });
    expect(redirectUrlToRoute("/circles/general/conversation/post-1?video=file-1&t=83")).toEqual({
      pathname: "/video/[id]",
      params: { id: "file-1", timeMs: "83000" },
    });
    expect(redirectUrlToRoute("/circles/general/conversation/post-1#decision-decision-1")).toEqual({
      pathname: "/conversation/[id]",
      params: { id: "post-1", decisionId: "decision-1" },
    });
    expect(redirectUrlToRoute("/circles/general/conversation/post-1/call/call-1")).toEqual({
      pathname: "/conversation/[id]",
      params: { id: "post-1", call: "call-1" },
    });
    expect(redirectUrlToRoute("/circles/general/conversation/post-1?call=call-1")).toEqual({
      pathname: "/conversation/[id]",
      params: { id: "post-1", call: "call-1" },
    });
    expect(redirectUrlToRoute("/people/member-1#message-message-1")).toEqual({
      pathname: "/person/[id]",
      params: { id: "member-1", message: "message-1" },
    });
    expect(
      redirectUrlToRoute(
        "/circles/general/conversation/post-1/call/call-1/summary?pane=chat&message=chat-1",
      ),
    ).toEqual({
      pathname: "/call/[callId]/summary",
      params: { callId: "call-1", message: "chat-1", pane: "chat" },
    });
  });

  it("opens chat message anchors and the conversation pane in the circle chat", () => {
    expect(redirectUrlToRoute("https://app.reintersect.com/circles/frens#chat-message-1")).toEqual({
      pathname: "/circle/[slug]",
      params: { slug: "frens", message: "message-1" },
    });
    expect(redirectUrlToRoute("/circles/frens?connected=1#chat-message-1")).toEqual({
      pathname: "/circle/[slug]",
      params: { slug: "frens", message: "message-1", connected: "1" },
    });
    expect(redirectUrlToRoute("/circles/frens?c=post-1")).toEqual({
      pathname: "/conversation/[id]",
      params: { id: "post-1" },
    });
    expect(redirectUrlToRoute("/circles/frens/board?c=post-2")).toEqual({
      pathname: "/conversation/[id]",
      params: { id: "post-2" },
    });
  });

  it("lands circle views on their native screens", () => {
    expect(redirectUrlToRoute("/circles/frens/conversations")).toBe("/circle/frens/conversations");
    expect(redirectUrlToRoute("/circles/frens/board/")).toBe("/circle/frens/board");
    expect(redirectUrlToRoute("/circles/frens/table")).toBe("/circle/frens/table");
    expect(redirectUrlToRoute("/circles/frens/app-streams")).toEqual({
      pathname: "/circle/[slug]/app-streams",
      params: { slug: "frens" },
    });
    expect(redirectUrlToRoute("/circles/frens/not-a-view")).toBeNull();
  });

  it("leaves the removed Files route unresolved like the web, and sends Files links to the chat", () => {
    expect(redirectUrlToRoute("/circles/frens/files")).toBeNull();
    expect(redirectUrlToRoute("/circles/frens/files?c=post-2")).toBeNull();
    expect(redirectUrlToRoute(circleViewPath({ teamSlug: "frens", view: "files" }))).toBe(
      "/circle/frens",
    );
  });

  it("routes 1:1 calls and their recaps to the person call screens", () => {
    expect(redirectUrlToRoute("/people/member-1/call/call-1")).toBe("/person/member-1/call/call-1");
    expect(
      redirectUrlToRoute(
        "/people/member-1/call/call-1/summary?source=activity&pane=chat&message=chat-1&item=item-1",
      ),
    ).toBe("/person/member-1/call/call-1/summary?pane=chat&message=chat-1&source=activity");
    expect(redirectUrlToRoute("/people/member-1/call/call-1/summary")).toBe(
      "/person/member-1/call/call-1/summary",
    );
  });

  it("opens Activity in the inbox tab with its item, subject and tab", () => {
    expect(redirectUrlToRoute("/activity?item=item-1&tab=worthKnowing")).toEqual({
      pathname: "/(app)/(tabs)/(inbox)",
      params: { item: "item-1", tab: "worthKnowing" },
    });
    expect(redirectUrlToRoute("/activity?subject=chatMessage:message-1&from=home_brief")).toEqual({
      pathname: "/(app)/(tabs)/(inbox)",
      params: { subject: "chatMessage:message-1", from: "home_brief" },
    });
    expect(redirectUrlToRoute("/activity")).toEqual({
      pathname: "/(app)/(tabs)/(inbox)",
      params: {},
    });
  });

  it("keeps an Activity link's focus and filter", () => {
    expect(
      redirectUrlToRoute(
        "/activity?subject=conversation%3Apost-1&focus=o%3Astatus%3Achange-1&filter=unread&from=push",
      ),
    ).toEqual({
      pathname: "/(app)/(tabs)/(inbox)",
      params: {
        subject: "conversation:post-1",
        focus: "o:status:change-1",
        filter: "unread",
        from: "push",
      },
    });
  });

  it("keeps the all circles and all people lists apart from circle and person links", () => {
    expect(redirectUrlToRoute("/circles/all")).toBe("/circles-all");
    expect(redirectUrlToRoute("/circles/all?external=true")).toEqual({
      pathname: "/circles-all",
      params: { external: "true" },
    });
    expect(redirectUrlToRoute("/people/all")).toBe("/people-all");
    expect(redirectUrlToRoute("/people/all/")).toBe("/people-all");
    expect(redirectUrlToRoute("/drafts")).toBe("/drafts");
  });

  it("routes the URLs notifications are built with", () => {
    expect(
      redirectUrlToRoute(
        getChatMessagePermalink({ origin: ORIGIN, teamSlug: "frens", messageId: "message-1" }),
      ),
    ).toEqual({ pathname: "/circle/[slug]", params: { slug: "frens", message: "message-1" } });
    expect(
      redirectUrlToRoute(
        getReplyPermalink({
          origin: ORIGIN,
          teamSlug: "frens",
          postId: "post-1",
          replyId: "reply-1",
        }),
      ),
    ).toEqual({ pathname: "/conversation/[id]", params: { id: "post-1", replyId: "reply-1" } });
    expect(
      redirectUrlToRoute(
        getMessagePermalink({ origin: ORIGIN, personId: "member-1", messageId: "message-1" }),
      ),
    ).toEqual({ pathname: "/person/[id]", params: { id: "member-1", message: "message-1" } });
    expect(
      redirectUrlToRoute(
        getDmCallPermalink({ origin: ORIGIN, personId: "member-1", callId: "call-1" }),
      ),
    ).toBe("/person/member-1/call/call-1");
    expect(
      redirectUrlToRoute(
        getDmCallRecapPermalink({
          origin: ORIGIN,
          personId: "member-1",
          callId: "call-1",
          message: "chat-1",
        }),
      ),
    ).toBe("/person/member-1/call/call-1/summary?pane=chat&message=chat-1");
    expect(redirectUrlToRoute(circleViewPath({ teamSlug: "frens", view: "conversations" }))).toBe(
      "/circle/frens/conversations",
    );
    expect(
      redirectUrlToRoute(
        getAgentConversationPermalink({ origin: ORIGIN, conversationId: "chat-1" }),
      ),
    ).toEqual({ pathname: "/agent/[id]", params: { id: "chat-1" } });
  });

  it("lands web destinations on their matching native tabs and settings", () => {
    expect(redirectUrlToRoute("/")).toBe("/(app)/(tabs)/(home)");
    expect(redirectUrlToRoute("/agents")).toBe("/(app)/(tabs)/(agents)");
    expect(redirectUrlToRoute("/search")).toBe("/(app)/(tabs)/(search)/search");
    expect(redirectUrlToRoute("/settings/workspace/members")).toBe("/settings/members");
    expect(redirectUrlToRoute("/settings/workspace/agents/env-vars")).toBe(
      "/settings/agents/workspace/env-vars",
    );
    expect(redirectUrlToRoute("/settings/developer/api-keys")).toBe("/settings/developer/api-keys");
    expect(redirectUrlToRoute("/notifications/notification-1")).toBe("/(app)/(tabs)/(inbox)");
    expect(redirectUrlToRoute("/settings/not-a-native-page")).toBeNull();
    expect(redirectUrlToRoute("/settings/workspace/referrals")).toBe("/settings/referrals");
    expect(redirectUrlToRoute("/auth/no-subscription")).toBe("/subscription");
    expect(redirectUrlToRoute("/onboarding/tools")).toBe("/setup");
    expect(redirectUrlToRoute("/onboarding/join-offer/")).toBe("/domain-join");
    expect(redirectUrlToRoute("/auth/accept-invite?id=invite-1")).toBeNull();
  });

  it("keeps settings query params and sections", () => {
    expect(redirectUrlToRoute("/settings/profile#profile-card")).toBe(
      "/settings/profile?section=profile-card",
    );
    expect(redirectUrlToRoute("/settings/workspace/profile")).toBe("/settings/profile");
    expect(redirectUrlToRoute("/settings/workspace/members?filter=pending")).toBe(
      "/settings/members?filter=pending",
    );
    expect(redirectUrlToRoute("/settings/workspace/members?invite=true")).toBe(
      "/settings/members?invite=true",
    );
    expect(redirectUrlToRoute("/settings/workspace/invites?invite=true")).toBe(
      "/settings/members?invite=true&filter=pending",
    );
    expect(redirectUrlToRoute("/settings/circle/frens/statuses")).toBe(
      "/circle/frens/settings/statuses",
    );
  });

  it("keeps circle app streams and integration links in their context", () => {
    expect(redirectUrlToRoute("/circles/frens/app-streams?stream=github-1&scope=all")).toEqual({
      pathname: "/circle/[slug]/app-streams",
      params: { slug: "frens", stream: "github-1", scope: "all" },
    });
    expect(redirectUrlToRoute("/circles/frens/slack#message-archive-1")).toEqual({
      pathname: "/circle/[slug]/slack",
      params: { slug: "frens", message: "archive-1" },
    });
    expect(redirectUrlToRoute("/circles/frens/slack")).toEqual({
      pathname: "/circle/[slug]/slack",
      params: { slug: "frens" },
    });
    expect(redirectUrlToRoute("/circles/frens/discord#message-sam_1")).toEqual({
      pathname: "/circle/[slug]/discord",
      params: { slug: "frens", message: "sam_1" },
    });
    expect(redirectUrlToRoute("/settings/circle/frens")).toBe("/circle/frens/settings");
    expect(redirectUrlToRoute("/settings/circle/frens/apps")).toBe("/circle/frens/settings/apps");
    expect(redirectUrlToRoute("/settings/circle/frens/webhooks")).toBe(
      "/circle/frens/settings/apps",
    );
    expect(redirectUrlToRoute("/settings/circle/frens/integrations/github")).toEqual({
      pathname: "/circle/[slug]/settings/integrations/[provider]",
      params: { slug: "frens", provider: "github" },
    });
    expect(redirectUrlToRoute("/settings/workspace/integrations/linear")).toEqual({
      pathname: "/settings/integrations/[provider]",
      params: { provider: "linear" },
    });
    expect(redirectUrlToRoute("/settings/agents/connectors?toolkitSlug=github")).toBe(
      "/settings/agents/connectors?toolkitSlug=github",
    );
  });

  it("keeps the connected welcome flag on a circle link", () => {
    expect(redirectUrlToRoute("/circles/acme-partners?connected=1")).toEqual({
      pathname: "/circle/[slug]",
      params: { connected: "1", slug: "acme-partners" },
    });
    expect(redirectUrlToRoute("/circles/acme-partners")).toBe("/circle/acme-partners");
  });

  it("hands circle connections and workspace imports to the web", () => {
    expect(redirectUrlToRoute("/settings/circle/frens/connections")).toEqual({
      pathname: "/web",
      params: { path: "/settings/circle/frens/connections" },
    });
    expect(redirectUrlToRoute("/settings/workspace/imports?provider=discord")).toEqual({
      pathname: "/web",
      params: { path: "/settings/workspace/imports?provider=discord" },
    });
    expect(webHandoffUrl("/settings/workspace/imports")).toBe(
      `${DASHBOARD_URL}/settings/workspace/imports`,
    );
    expect(webHandoffUrl("/settings/workspace/members")).toBeNull();
    expect(webHandoffUrl("//attacker.example/settings/workspace/imports")).toBeNull();
    expect(webHandoffUrl(undefined)).toBeNull();
  });

  it("opens stories on the web, from a notification, a link or the list", () => {
    expect(redirectUrlToRoute(`${ORIGIN}/stories/story-pricing`)).toEqual({
      pathname: "/web",
      params: { path: "/stories/story-pricing" },
    });
    expect(redirectUrlToRoute("/stories/story-pricing/")).toEqual({
      pathname: "/web",
      params: { path: "/stories/story-pricing/" },
    });
    expect(redirectUrlToRoute("/stories?view=list")).toEqual({
      pathname: "/web",
      params: { path: "/stories?view=list" },
    });
    expect(webHandoffUrl("/stories/story-pricing")).toBe(`${DASHBOARD_URL}/stories/story-pricing`);
    expect(webHandoffUrl("/stories/story-pricing/history")).toBeNull();
    expect(redirectUrlToRoute("https://attacker.example/stories/story-pricing")).toBeNull();
  });

  it("rejects malformed and external origins", () => {
    expect(redirectUrlToRoute("https://[")).toBeNull();
    expect(redirectUrlToRoute("https://attacker.example/agents/chat-1")).toBeNull();
    expect(redirectUrlToRoute("javascript:/agents/chat-1")).toBeNull();
  });
});
