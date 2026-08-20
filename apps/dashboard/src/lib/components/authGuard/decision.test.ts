import type { AuthGuardData } from "$lib/components/authGuard/types";
import { describe, expect, it } from "vitest";
import {
  getAuthGuardDecision,
  getAuthGuardModel,
  getAuthRedirectDestination,
  getAuthRouteDecision,
  getOnboardingRouteDecision,
} from "$lib/components/authGuard/decision";

const fullAuthData = {
  user: { id: "user_1", firstName: "Ada", lastName: "Lovelace" },
  member: { id: "member_1" },
  session: { activeOrganizationId: "org_1" },
  activeSubscription: { id: "sub_1", plan: "cartographer", referenceId: "org_1" },
} satisfies AuthGuardData;

describe("getAuthRedirectDestination", () => {
  it("uses one canonical target pool for each auth state", () => {
    expect(getAuthRedirectDestination(undefined)).toEqual({
      reason: "no_user",
      targetPath: "/auth",
    });
    expect(
      getAuthRedirectDestination({
        ...fullAuthData,
        user: { id: "user_1", firstName: "null", lastName: "null" },
      }),
    ).toEqual({ reason: "onboarding_incomplete", targetPath: "/onboarding/you" });
    expect(getAuthRedirectDestination({ ...fullAuthData, member: undefined })).toEqual({
      reason: "no_member",
      targetPath: "/onboarding/workspace",
    });
    expect(
      getAuthRedirectDestination({
        hasOrganizations: true,
        session: { activeOrganizationId: null },
        user: fullAuthData.user,
      }),
    ).toEqual({ reason: "no_organization", targetPath: "/auth/pick-org" });
    expect(getAuthRedirectDestination({ ...fullAuthData, member: undefined }, "invite_1")).toEqual({
      reason: "no_member",
      targetPath: "/onboarding/join-workspace",
    });
    expect(getAuthRedirectDestination(fullAuthData, "invite_1")).toEqual({
      reason: "no_member",
      targetPath: "/onboarding/join-workspace",
    });
    expect(
      getAuthRedirectDestination({ ...fullAuthData, session: { activeOrganizationId: undefined } }),
    ).toEqual({ reason: "no_organization", targetPath: "/auth/pick-org" });
    expect(getAuthRedirectDestination({ ...fullAuthData, activeSubscription: undefined })).toEqual({
      reason: "no_subscription",
      targetPath: "/auth/no-subscription",
    });
    expect(getAuthRedirectDestination(fullAuthData)).toEqual({ targetPath: "/" });
  });
});

describe("getAuthGuardDecision", () => {
  it("waits while the auth query is initially pending", () => {
    expect(getAuthGuardDecision(undefined, true)).toEqual({ status: "waiting" });
  });

  it("redirects missing users to auth", () => {
    expect(getAuthGuardDecision(undefined, false)).toEqual({
      status: "redirect",
      reason: "no_user",
      targetPath: "/auth",
    });
  });

  it("redirects users with incomplete onboarding", () => {
    expect(
      getAuthGuardDecision(
        { ...fullAuthData, user: { id: "user_1", firstName: "null", lastName: "null" } },
        false,
      ),
    ).toEqual({
      status: "redirect",
      reason: "onboarding_incomplete",
      targetPath: "/onboarding/you",
    });
  });

  it("redirects users without a member to workspace onboarding", () => {
    expect(getAuthGuardDecision({ ...fullAuthData, member: undefined }, false)).toEqual({
      status: "redirect",
      reason: "no_member",
      targetPath: "/onboarding/workspace",
    });
  });

  it("redirects users without an active organization to pick an organization", () => {
    expect(
      getAuthGuardDecision(
        { ...fullAuthData, session: { activeOrganizationId: undefined } },
        false,
      ),
    ).toEqual({
      status: "redirect",
      reason: "no_organization",
      targetPath: "/auth/pick-org",
    });
  });

  it("redirects partial auth users with organizations but no active organization to pick one", () => {
    expect(
      getAuthGuardDecision(
        {
          hasOrganizations: true,
          session: { activeOrganizationId: null },
          user: fullAuthData.user,
        },
        false,
      ),
    ).toEqual({
      status: "redirect",
      reason: "no_organization",
      targetPath: "/auth/pick-org",
    });
  });

  it("redirects users without an active subscription before opening the render gate", () => {
    expect(getAuthGuardDecision({ ...fullAuthData, activeSubscription: undefined }, false)).toEqual(
      {
        status: "redirect",
        reason: "no_subscription",
        targetPath: "/auth/no-subscription",
      },
    );
  });

  it("opens the render gate when every guard passes", () => {
    expect(getAuthGuardDecision(fullAuthData, false)).toEqual({ status: "ready" });
  });

  it("derives ready context and render decision from the same auth data", () => {
    expect(getAuthGuardModel(undefined, true)).toEqual({
      context: {
        memberId: "",
        orgId: "",
        userId: "",
        featurebaseHash: undefined,
        featurebaseToken: undefined,
        intercomHash: undefined,
        intercomToken: undefined,
        meilisearchToken: undefined,
        activeSubscription: undefined,
        subscriptions: [],
      },
      decision: { status: "waiting" },
    });

    expect(getAuthGuardModel(fullAuthData, false)).toEqual({
      context: {
        memberId: fullAuthData.member.id,
        orgId: fullAuthData.session.activeOrganizationId,
        userId: fullAuthData.user.id,
        featurebaseHash: undefined,
        featurebaseToken: undefined,
        intercomHash: undefined,
        intercomToken: undefined,
        meilisearchToken: undefined,
        activeSubscription: fullAuthData.activeSubscription,
        subscriptions: [],
      },
      decision: { status: "ready" },
    });
  });
});

describe("getAuthRouteDecision", () => {
  it("renders auth routes for signed-out users", () => {
    expect(getAuthRouteDecision(undefined, "/auth")).toEqual({ status: "ready" });
  });

  it("redirects signed-in incomplete users to profile onboarding", () => {
    expect(
      getAuthRouteDecision(
        { ...fullAuthData, user: { id: "user_1", firstName: null, lastName: null } },
        "/auth",
      ),
    ).toEqual({ status: "redirect", targetPath: "/onboarding/you" });
  });

  it("keeps accept-invite reachable for signed-in users", () => {
    expect(getAuthRouteDecision(fullAuthData, "/auth/accept-invite")).toEqual({
      status: "ready",
    });
  });

  it("keeps the mcp login page reachable for signed-in users", () => {
    expect(getAuthRouteDecision(fullAuthData, "/auth/mcp")).toEqual({ status: "ready" });
  });

  it("keeps the mcp consent page reachable for signed-in users", () => {
    expect(getAuthRouteDecision(fullAuthData, "/auth/mcp/consent")).toEqual({ status: "ready" });
  });

  it("keeps the mcp consent page reachable without an active organization", () => {
    expect(
      getAuthRouteDecision(
        { ...fullAuthData, session: { activeOrganizationId: null } },
        "/auth/mcp/consent",
      ),
    ).toEqual({ status: "ready" });
  });

  it("redirects signed-in users with no active organization to pick-org", () => {
    expect(
      getAuthRouteDecision({ ...fullAuthData, session: { activeOrganizationId: null } }, "/auth"),
    ).toEqual({ status: "redirect", targetPath: "/auth/pick-org" });
  });

  it("keeps pick-org rendered while resolving organization selection", () => {
    expect(
      getAuthRouteDecision(
        { ...fullAuthData, session: { activeOrganizationId: null } },
        "/auth/pick-org",
      ),
    ).toEqual({ status: "ready" });
  });

  it("keeps partial auth users with organizations on pick-org", () => {
    expect(
      getAuthRouteDecision(
        {
          hasOrganizations: true,
          session: { activeOrganizationId: null },
          user: fullAuthData.user,
        },
        "/auth/pick-org",
      ),
    ).toEqual({ status: "ready" });
  });

  it("redirects partial auth users without organizations away from pick-org", () => {
    expect(
      getAuthRouteDecision(
        {
          hasOrganizations: false,
          session: { activeOrganizationId: null },
          user: fullAuthData.user,
        },
        "/auth/pick-org",
      ),
    ).toEqual({ status: "redirect", targetPath: "/onboarding/workspace" });
  });

  it("redirects signed-in users without a subscription to no-subscription", () => {
    expect(
      getAuthRouteDecision({ ...fullAuthData, activeSubscription: undefined }, "/auth"),
    ).toEqual({ status: "redirect", targetPath: "/auth/no-subscription" });
  });

  it("redirects fully ready users home", () => {
    expect(getAuthRouteDecision(fullAuthData, "/auth")).toEqual({
      status: "redirect",
      targetPath: "/",
    });
  });
});

describe("getOnboardingRouteDecision", () => {
  it("redirects signed-out users to auth", () => {
    expect(getOnboardingRouteDecision(undefined, "/onboarding/you")).toEqual({
      status: "redirect",
      targetPath: "/auth",
    });
  });

  it("keeps incomplete users on profile onboarding", () => {
    expect(
      getOnboardingRouteDecision(
        { ...fullAuthData, user: { id: "user_1", firstName: "null", lastName: "null" } },
        "/onboarding/you",
      ),
    ).toEqual({ status: "ready" });
  });

  it("redirects incomplete users back to profile onboarding", () => {
    expect(
      getOnboardingRouteDecision(
        { ...fullAuthData, user: { id: "user_1", firstName: "null", lastName: "null" } },
        "/onboarding/workspace",
      ),
    ).toEqual({ status: "redirect", targetPath: "/onboarding/you" });
  });

  it("keeps named users without an organization on workspace onboarding", () => {
    expect(
      getOnboardingRouteDecision(
        { ...fullAuthData, member: undefined, session: { activeOrganizationId: null } },
        "/onboarding/workspace",
      ),
    ).toEqual({ status: "ready", inviteId: undefined });
  });

  it("routes named users with pending invites to join-workspace", () => {
    expect(
      getOnboardingRouteDecision(
        { ...fullAuthData, member: undefined, session: { activeOrganizationId: null } },
        "/onboarding/workspace",
        "invite_1",
      ),
    ).toEqual({
      status: "redirect",
      inviteId: "invite_1",
      targetPath: "/onboarding/join-workspace",
    });
  });

  it("redirects users with an active organization home", () => {
    expect(getOnboardingRouteDecision(fullAuthData, "/onboarding/you")).toEqual({
      status: "redirect",
      inviteId: undefined,
      targetPath: "/",
    });
  });

  it("keeps fully onboarded users on the invite-team onboarding step", () => {
    expect(getOnboardingRouteDecision(fullAuthData, "/onboarding/invite-team")).toEqual({
      status: "ready",
      inviteId: undefined,
    });
  });

  it("keeps users with an active organization on join-workspace when an invite is pending", () => {
    expect(
      getOnboardingRouteDecision(fullAuthData, "/onboarding/join-workspace", "invite_1"),
    ).toEqual({
      status: "ready",
      inviteId: "invite_1",
    });
  });
});
