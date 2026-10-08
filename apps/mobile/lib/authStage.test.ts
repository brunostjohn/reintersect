/// <reference types="jest" />
import { type ResolveAuthStageOptions, resolveAuthStage } from "./authStage";

const settled = (overrides: Partial<ResolveAuthStageOptions>): ResolveAuthStageOptions => ({
  activeOrganizationId: "org-1",
  hasCompletedProfile: true,
  hasPendingInvite: false,
  domainJoinOffer: "none",
  hasUser: true,
  orgCount: 1,
  pending: false,
  subscription: "active",
  ...overrides,
});

describe("resolveAuthStage", () => {
  it("waits while auth queries are pending or refetching", () => {
    expect(resolveAuthStage(settled({ pending: true }))).toBeUndefined();
  });

  it("treats a settled session without a user as logged out", () => {
    expect(resolveAuthStage(settled({ hasUser: false }))).toBe("loggedOut");
  });

  it("routes an active org to the app regardless of a stale org list", () => {
    expect(resolveAuthStage(settled({ orgCount: undefined }))).toBe("app");
    expect(resolveAuthStage(settled({ orgCount: 0 }))).toBe("app");
    expect(resolveAuthStage(settled({ hasCompletedProfile: false }))).toBe("onboarding");
  });

  it("routes incomplete profiles and explicitly org-less users to onboarding", () => {
    expect(
      resolveAuthStage(settled({ activeOrganizationId: null, hasCompletedProfile: false })),
    ).toBe("onboarding");
    expect(resolveAuthStage(settled({ activeOrganizationId: null, orgCount: 0 }))).toBe(
      "onboarding",
    );
  });

  it("prioritizes an explicit invite and a claimed-domain offer before workspace selection", () => {
    expect(
      resolveAuthStage(settled({ hasPendingInvite: true, domainJoinOffer: "available" })),
    ).toBe("onboarding");
    expect(resolveAuthStage(settled({ domainJoinOffer: "checking" }))).toBeUndefined();
    expect(resolveAuthStage(settled({ domainJoinOffer: "available" }))).toBe("joinOffer");
    expect(
      resolveAuthStage(
        settled({ activeOrganizationId: null, orgCount: 0, domainJoinOffer: "available" }),
      ),
    ).toBe("joinOffer");
  });

  it("treats an unavailable org list as non-blocking when no org is active", () => {
    expect(resolveAuthStage(settled({ activeOrganizationId: null, orgCount: undefined }))).toBe(
      "pickOrg",
    );
  });

  it("treats null AND undefined active org as not picked", () => {
    expect(resolveAuthStage(settled({ activeOrganizationId: null }))).toBe("pickOrg");
    expect(resolveAuthStage(settled({ activeOrganizationId: undefined }))).toBe("pickOrg");
  });

  it("waits for the subscription lookup before gating on it", () => {
    expect(resolveAuthStage(settled({ subscription: "loading" }))).toBeUndefined();
  });

  it("routes missing subscriptions to the paywall and paid orgs to the app", () => {
    expect(resolveAuthStage(settled({ subscription: "none" }))).toBe("subscription");
    expect(resolveAuthStage(settled({ subscription: "active" }))).toBe("app");
    expect(resolveAuthStage(settled({ subscription: "past_due" }))).toBe("app");
    expect(resolveAuthStage(settled({ subscription: "trialing" }))).toBe("app");
    expect(resolveAuthStage(settled({ subscription: "error" }))).toBe("subscriptionError");
  });
});
