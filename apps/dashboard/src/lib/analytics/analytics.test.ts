import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ capture: vi.fn() }));
vi.mock("$app/environment", () => ({ browser: true, building: false }));
vi.mock("$lib/posthog", () => ({ posthog: { capture: mocks.capture } }));
vi.mock("$lib/product", () => ({ getProduct: () => "pwa" }));
vi.mock("$lib/analytics/onboardingFlow", () => ({ getOnboardingFlowId: () => "flow-1" }));

beforeEach(() => {
  vi.resetModules();
  mocks.capture.mockReset();
  vi.stubEnv("APP_DEPLOYMENT_ENV", "production");
});

describe("analytics payloads", () => {
  it("keeps app, checklist and target workspace dimensions separate from context", async () => {
    const { analytics, setAnalyticsContext } = await import("./index");
    setAnalyticsContext({
      userId: "user-1",
      memberId: "member-1",
      workspaceId: "active-workspace",
    });
    analytics.capture("app_opened", { app_surface: "pwa" });
    analytics.capture("setup_checklist_shown", { checklist_surface: "home", open_items: 2 });
    analytics.capture("setup_checklist_shown", { checklist_surface: "sidebar", open_items: 2 });
    analytics.capture("domain_join_offer_shown", { target_workspace_id: "offered-workspace" });

    for (const [, properties] of mocks.capture.mock.calls) {
      expect(properties).toMatchObject({
        surface: "frontend",
        product: "pwa",
        workspace_id: "active-workspace",
      });
    }
    expect(mocks.capture.mock.calls[0]?.[1]).toHaveProperty("app_surface", "pwa");
    expect(mocks.capture.mock.calls[1]?.[1]).toHaveProperty("checklist_surface", "home");
    expect(mocks.capture.mock.calls[2]?.[1]).toHaveProperty("checklist_surface", "sidebar");
    expect(mocks.capture.mock.calls[3]?.[1]).toHaveProperty(
      "target_workspace_id",
      "offered-workspace",
    );
  });

  it("retains an offered workspace when actor context is absent", async () => {
    const { analytics, clearAnalyticsContext } = await import("./index");
    clearAnalyticsContext();
    analytics.capture("domain_join_offer_accepted", { target_workspace_id: "offered-workspace" });
    expect(mocks.capture.mock.calls[0]?.[1]).toMatchObject({
      target_workspace_id: "offered-workspace",
    });
    expect(mocks.capture.mock.calls[0]?.[1]).not.toHaveProperty("workspace_id");
  });

  it("does not throw when analytics delivery fails", async () => {
    const { analytics } = await import("./index");
    mocks.capture.mockImplementation(() => {
      throw new Error("transport unavailable");
    });
    expect(() => analytics.capture("app_opened", { app_surface: "web" })).not.toThrow();
    expect(() =>
      analytics.capture("external_reference_inserted", {
        provider: "linear",
        source: "paste_url",
        display: "chip",
      }),
    ).not.toThrow();
    expect(() =>
      analytics.capture("notification_toast_presented", {
        notification_id: "notification-1",
        notification_type: "new-direct-message",
        push_subscribed: true,
      }),
    ).not.toThrow();
  });
});

it("keeps diagnostic and onboarding failure properties closed", async () => {
  const { expectTypeOf } = await import("vitest");
  expectTypeOf<string>().not.toExtend<
    import("./types").FrontendAnalyticsProperties<"error_boundary_shown">["failure_category"]
  >();
  expectTypeOf<string>().not.toExtend<
    import("./types").FrontendAnalyticsProperties<"onboarding_tool_connect_failed">["reason"]
  >();
});
