/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides these globals in the native test runtime.

import type { ReactNode } from "react";
import { render } from "@testing-library/react-native";
import WorkspaceSettingsScreen from "@/app/(app)/settings/workspace";

const mockOrg: { emailDomain: string | null } = { emailDomain: null };
const mockDomainMounts: Array<string | null | undefined> = [];

jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: () => [
    { id: "workspace", name: "Workspace", emailDomain: mockOrg.emailDomain },
    { type: "complete" },
  ],
  useZero: () => ({ mutate: jest.fn() }),
}));
jest.mock("@reintersect/zero", () => ({
  mutators: { org: { update: (input: unknown) => input } },
  queries: { orgs: { current: () => undefined } },
}));
jest.mock("@/hooks/useMe", () => ({
  useMe: () => ({ me: { role: "owner" }, isAdminOrOwner: true }),
}));
jest.mock("@/hooks/useDraftField", () => ({
  useDraftField: () => ({ value: "Workspace", dirty: false, onChange: jest.fn() }),
}));
jest.mock("@tanstack/react-query", () => ({
  useMutation: () => ({ isPending: false, mutateAsync: jest.fn() }),
}));
jest.mock("@/lib/effect/client", () => ({
  eq: { mutationOptions: (options: unknown) => options },
}));
jest.mock("@/lib/effect/api", () => ({ APIClient: {} }));
jest.mock("@/components/settings/WorkspaceDomain", () => {
  const React = require("react") as typeof import("react");
  const { Text } = require("react-native") as typeof import("react-native");
  return {
    WorkspaceDomain: ({ claimedDomain }: { claimedDomain: string | null | undefined }) => {
      React.useEffect(() => {
        mockDomainMounts.push(claimedDomain);
      }, []);
      return <Text>{claimedDomain ?? "unclaimed"}</Text>;
    },
  };
});
jest.mock("@/components/settings/SettingsScaffold", () => ({
  SettingsScaffold: ({ children }: { children: ReactNode }) => {
    const { View } = require("react-native") as typeof import("react-native");
    return <View>{children}</View>;
  },
  SettingsFieldLabel: ({ children }: { children: ReactNode }) => {
    const { View } = require("react-native") as typeof import("react-native");
    return <View>{children}</View>;
  },
}));
jest.mock("@/components/settings/ImageUploadRow", () => ({
  ImageUploadRow: ({ children }: { children: ReactNode }) => {
    const { View } = require("react-native") as typeof import("react-native");
    return <View>{children}</View>;
  },
}));
jest.mock("@/components/settings/SettingsField", () => ({ SettingsField: () => null }));
jest.mock("@/components/OrgLogo", () => ({ OrgLogo: () => null }));
jest.mock("@/lib/apolloCdn", () => ({ entityImageUri: () => undefined, LARGE_AVATAR_RUNG: 256 }));
jest.mock("@/lib/imagePickerUpload", () => ({ createImagePickerUpload: () => jest.fn() }));
jest.mock("@reintersect/ui-react-native", () => ({
  ...jest.requireActual<object>("@reintersect/ui-react-native/theme"),
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
  Button: require("react-native").View,
  Input: require("react-native").View,
  Text: require("react-native").Text,
}));

it("resets domain action state across claim and release transitions", () => {
  mockOrg.emailDomain = null;
  mockDomainMounts.length = 0;
  const screen = render(<WorkspaceSettingsScreen />);
  expect(mockDomainMounts).toEqual([null]);

  mockOrg.emailDomain = "acme.com";
  screen.rerender(<WorkspaceSettingsScreen />);
  expect(mockDomainMounts).toEqual([null, "acme.com"]);

  mockOrg.emailDomain = null;
  screen.rerender(<WorkspaceSettingsScreen />);
  expect(mockDomainMounts).toEqual([null, "acme.com", null]);

  mockOrg.emailDomain = "other.com";
  screen.rerender(<WorkspaceSettingsScreen />);
  expect(mockDomainMounts).toEqual([null, "acme.com", null, "other.com"]);
});
