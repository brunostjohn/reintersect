/// <reference types="jest" />

import { DASHBOARD_URL } from "./constants";
import { redirectUrlToRoute, webHandoffUrl } from "./routes";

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
      params: { id: "member-1", messageId: "message-1" },
    });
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

  it("rejects malformed and external origins", () => {
    expect(redirectUrlToRoute("https://[")).toBeNull();
    expect(redirectUrlToRoute("https://attacker.example/agents/chat-1")).toBeNull();
    expect(redirectUrlToRoute("javascript:/agents/chat-1")).toBeNull();
  });
});
