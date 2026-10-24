/// <reference types="jest" />

import type { SettingsLink } from "@/components/settings/SettingsLinkGroup";
import { render } from "@testing-library/react-native";
import SettingsScreen from "@/app/(app)/settings/index";

interface FakeItem {
  kind: string;
  key: string;
  row?: { kind: string; link?: SettingsLink };
}

const mockItems: FakeItem[] = [];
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
jest.mock("@/components/lists/CardCell", () => ({ CardCell: () => null }));
jest.mock("@/components/settings/SettingsControls", () => ({
  SettingsActionRow: () => null,
  SettingsDetailRow: () => null,
}));
jest.mock("@/components/settings/SettingsList", () => ({
  SettingsList: ({ items }: { items: ReadonlyArray<FakeItem> }) => {
    mockItems.splice(0, mockItems.length, ...items);
    return null;
  },
}));
jest.mock("@/components/settings/SettingsScaffold", () => ({ SettingsRow: () => null }));
jest.mock("@/components/settings/SettingsSectionChrome", () => ({
  SettingsSectionChrome: () => null,
}));
jest.mock("@/hooks/useAgentNoun", () => ({ useAgentNoun: () => ({ titlePlural: "Agents" }) }));
jest.mock("@/hooks/useMe", () => ({ useMe: () => mockMe }));
jest.mock("@/hooks/useSignOut", () => ({
  useSignOut: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock("@/lib/confirm", () => ({ confirmDestructive: jest.fn() }));
jest.mock("@/lib/prefetch/usePrefetch", () => ({ usePrefetchIntent: () => jest.fn() }));
jest.mock("@/hooks/publicLinks/usePublicLinksFlag", () => ({ usePublicLinksFlag: () => mockFlag }));

const groupLinks = (section: string) =>
  mockItems.flatMap((item) =>
    item.kind === "row" && item.key.startsWith(`${section}:`) && item.row?.link
      ? [item.row.link]
      : [],
  );

const linkIds = (section: string) => groupLinks(section).map(({ id }) => id);

beforeEach(() => {
  mockItems.length = 0;
  mockPush.mockReset();
  mockFlag.enabled = true;
  mockMe.isAdminOrOwner = true;
});

it("offers your public links after MCP and the workspace page after integrations", () => {
  render(<SettingsScreen />);

  expect(linkIds("general").slice(-2)).toEqual(["mcp", "public-links"]);
  expect(linkIds("workspace")).toContain("workspace-public-links");
  expect(linkIds("workspace").indexOf("workspace-public-links")).toBe(
    linkIds("workspace").indexOf("integrations") + 1,
  );

  groupLinks("general")
    .find(({ id }) => id === "public-links")
    ?.onPress();
  groupLinks("workspace")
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

  expect(linkIds("general")).toContain("public-links");
  expect(linkIds("workspace")).not.toContain("workspace-public-links");
});

it("hides both entries while the public links flag is off", () => {
  mockFlag.enabled = false;
  render(<SettingsScreen />);

  expect(linkIds("general")).not.toContain("public-links");
  expect(linkIds("workspace")).not.toContain("workspace-public-links");
});
