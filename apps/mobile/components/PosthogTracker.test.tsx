/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { act, render, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";
import { posthog } from "@/lib/posthog";
import { PosthogTracker, useAgentsEnabled } from "./PosthogTracker";

jest.mock("expo-router", () => ({ usePathname: () => "/agent" }));
jest.mock("@/lib/auth", () => ({
  auth: {
    useSession: () => ({ data: { user: { id: "user-a", email: "a@example.com", name: "A" } } }),
    useActiveOrganization: () => ({
      data: { id: "org-a", name: "A", slug: "a", createdAt: new Date(0) },
    }),
  },
}));
jest.mock("@/lib/member", () => ({
  useActiveMemberIds: () => ({ userId: "user-a", memberId: "member-a", orgId: "org-a" }),
}));
jest.mock("@/lib/constants", () => ({ dev: false }));
jest.mock("@/lib/analytics", () => ({
  setMobileAnalyticsContext: jest.fn(),
  clearMobileAnalyticsContext: jest.fn(),
}));
jest.mock("@/lib/posthog", () => ({
  posthogConfigured: true,
  identifyUser: jest.fn(),
  resetAnalytics: jest.fn(),
  posthog: {
    group: jest.fn(),
    screen: jest.fn(),
    onFeatureFlags: jest.fn(() => jest.fn()),
    reloadFeatureFlags: jest.fn(),
    reloadFeatureFlagsAsync: jest.fn().mockResolvedValue(undefined),
  },
}));

const FlagStatus = () => {
  const enabled = useAgentsEnabled();
  if (enabled === null) return <Text>pending</Text>;
  return <Text>{enabled ? "enabled" : "disabled"}</Text>;
};

it("recovers from a failed flag fetch when the SDK later receives workspace flags", async () => {
  const screen = render(
    <PosthogTracker>
      <FlagStatus />
    </PosthogTracker>,
  );
  await waitFor(() => expect(screen.getByText("disabled")).toBeTruthy());
  const onFlags = jest.mocked(posthog.onFeatureFlags).mock.calls[0]?.[0];
  expect(onFlags).toBeDefined();
  act(() => {
    onFlags?.({ agents: true });
  });
  expect(screen.getByText("enabled")).toBeTruthy();
  expect(posthog.group).toHaveBeenCalledWith(
    "organization",
    "org-a",
    expect.objectContaining({ name: "A" }),
  );
});
