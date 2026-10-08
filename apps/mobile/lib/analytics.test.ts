/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { posthog } from "@/lib/posthog";
import {
  captureMobileEvent,
  clearMobileAnalyticsContext,
  setMobileAnalyticsContext,
} from "./analytics";

jest.mock("@/lib/posthog", () => ({ posthog: { capture: jest.fn() } }));

const mockCapture = jest.mocked(posthog.capture);

afterEach(() => {
  clearMobileAnalyticsContext();
  mockCapture.mockClear();
});

it("attributes authenticated events to the current mobile member and workspace", () => {
  setMobileAnalyticsContext({
    member_id: "member-a",
    user_id: "user-a",
    workspace_id: "workspace-a",
  });
  captureMobileEvent("post_resource_clicked", {
    post_id: "post-a",
    group: "linked",
    provider: "linear",
  });

  expect(mockCapture).toHaveBeenCalledWith("post_resource_clicked", {
    post_id: "post-a",
    group: "linked",
    provider: "linear",
    member_id: "member-a",
    user_id: "user-a",
    workspace_id: "workspace-a",
    product: "mobile",
    surface: "frontend",
  });
});

it("does not carry an old workspace into an auth-stage event", () => {
  setMobileAnalyticsContext({
    member_id: "member-a",
    user_id: "user-a",
    workspace_id: "workspace-a",
  });
  clearMobileAnalyticsContext();
  captureMobileEvent("domain_join_offer_accepted", { target_workspace_id: "workspace-b" });

  expect(mockCapture.mock.calls[0]?.[1]).toEqual({
    target_workspace_id: "workspace-b",
    product: "mobile",
    surface: "frontend",
  });
});

it("keeps an accepted product action unaffected when analytics throws", () => {
  mockCapture.mockImplementationOnce(() => {
    throw new Error("Analytics unavailable");
  });
  expect(() =>
    captureMobileEvent("domain_join_offer_shown", { target_workspace_id: "workspace-b" }),
  ).not.toThrow();
});
