/// <reference types="jest" />

import type { ReactNode } from "react";
import type { SettingsLink } from "@/components/settings/SettingsLinkGroup";
import { m } from "@reintersect/copy/messages";
import { render } from "@testing-library/react-native";
import SettingsScreen from "@/app/(app)/settings/index";

interface FakeGroup {
  header?: string;
  links: ReadonlyArray<SettingsLink>;
}

const mockGroups: FakeGroup[] = [];
const mockPush = jest.fn();
const mockFlag = { enabled: true, resolved: true };
const mockMe = { isAdminOrOwner: true };

jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: () => [[], { type: "complete" }],
}));
jest.mock("@reintersect/zero", () => ({
  queries: {
    orgs: { pendingInvitations: () => "invitations" },
    circles: { myCircles: () => "circles" },
  },
}));
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { version: "1.0.0" } },
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn() }));
jest.mock("@/components/calls/useCallsEnabled", () => ({ useCallsEnabled: () => false }));
jest.mock("@/components/PosthogTracker", () => ({ useAgentsEnabled: () => false }));
jest.mock("@/components/settings/SettingsControls", () => ({
  SettingsActionRow: () => null,
  SettingsDetailRow: () => null,
}));
jest.mock("@/components/settings/SettingsLinkGroup", () => ({
  SettingsLinkGroup: (group: FakeGroup) => {
    mockGroups.push(group);
    return null;
  },
}));
jest.mock("@/components/settings/SettingsScaffold", () => ({
  SettingsScaffold: ({ children }: { children: ReactNode }) => children,
  SettingsCard: ({ children }: { children: ReactNode }) => children,
  SettingsRowDivider: () => null,
}));
jest.mock("@/hooks/useAgentNoun", () => ({ useAgentNoun: () => ({ titlePlural: "Agents" }) }));
jest.mock("@/hooks/useMe", () => ({ useMe: () => mockMe }));
jest.mock("@/hooks/useSignOut", () => ({
  useSignOut: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock("@/lib/confirm", () => ({ confirmDestructive: jest.fn() }));
jest.mock("@/hooks/publicLinks/usePublicLinksFlag", () => ({ usePublicLinksFlag: () => mockFlag }));

const groupLinks = (header: string) =>
  mockGroups.find((group) => group.header === header)?.links ?? [];

const linkIds = (header: string) => groupLinks(header).map(({ id }) => id);

beforeEach(() => {
  mockGroups.length = 0;
  mockPush.mockReset();
  mockFlag.enabled = true;
  mockMe.isAdminOrOwner = true;
});

it("offers your public links after MCP and the workspace page after integrations", () => {
  render(<SettingsScreen />);

  expect(linkIds(m.common_labels_general()).slice(-2)).toEqual(["mcp", "public-links"]);
  expect(linkIds(m.common_labels_workspace())).toContain("workspace-public-links");
  expect(linkIds(m.common_labels_workspace()).indexOf("workspace-public-links")).toBe(
    linkIds(m.common_labels_workspace()).indexOf("integrations") + 1,
  );

  groupLinks(m.common_labels_general())
    .find(({ id }) => id === "public-links")
    ?.onPress();
  groupLinks(m.common_labels_workspace())
    .find(({ id }) => id === "workspace-public-links")
    ?.onPress();

  expect(mockPush.mock.calls).toEqual([
    ["/settings/public-links"],
    ["/settings/workspace/public-links"],
  ]);
});

it("hides the workspace page from members who are not admins", () => {
  mockMe.isAdminOrOwner = false;
  render(<SettingsScreen />);

  expect(linkIds(m.common_labels_general())).toContain("public-links");
  expect(linkIds(m.common_labels_workspace())).not.toContain("workspace-public-links");
});

it("hides both entries while the public links flag is off", () => {
  mockFlag.enabled = false;
  render(<SettingsScreen />);

  expect(linkIds(m.common_labels_general())).not.toContain("public-links");
  expect(linkIds(m.common_labels_workspace())).not.toContain("workspace-public-links");
});
