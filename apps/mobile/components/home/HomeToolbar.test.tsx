/// <reference types="jest" />

import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { act, render, waitFor } from "@testing-library/react-native";
import { HomeToolbar } from "./HomeToolbar";

const mockReplace = jest.fn();
const mockSetActive = jest.fn(async (_args: { organizationId: string }) => ({ error: null }));
const mockRefetchSession = jest.fn(() => Promise.resolve());
const mockRefetchMember = jest.fn(() => Promise.resolve());
const mockDropdowns: { current: Record<string, { label: string; onPress?: () => void }[]> } = {
  current: {},
};
const mockEditStatus = jest.fn();
const mockSheetsState = { statusOpen: false };
const mockSheets: { current: unknown } = { current: null };

jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("@tanstack/react-query", () => ({
  useMutation: ({
    mutationFn,
    onSuccess,
  }: {
    mutationFn: (id: string) => Promise<void>;
    onSuccess: () => void;
  }) => ({
    isPending: false,
    mutate: (id: string) => {
      void mutationFn(id).then(onSuccess);
    },
  }),
}));
jest.mock("expo-router", () => {
  const Toolbar = ({ children }: { children: ReactNode }) => <>{children}</>;
  Toolbar.View = ({ children }: { children: ReactNode }) => <>{children}</>;
  Toolbar.Button = () => null;
  return {
    Stack: { Toolbar },
    useRouter: () => ({ push: jest.fn(), replace: mockReplace }),
  };
});
jest.mock("@reintersect/ui-react-native", () => ({
  Text: require("react-native").Text,
}));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/components/OrgLogo", () => ({ OrgLogo: () => null }));
jest.mock("@/lib/toast", () => ({ showToast: jest.fn() }));
jest.mock("@/components/AvatarWrapper", () => ({ UserAvatar: () => null }));
jest.mock("@/components/menus/NativeDropdown", () => ({
  NativeDropdown: ({
    items,
    label,
  }: {
    items: { label: string; onPress?: () => void }[];
    label: string;
  }) => {
    mockDropdowns.current[label] = items;
    return null;
  },
}));
jest.mock("@/components/memberStatus/useAccountStatusMenu", () => ({
  useAccountStatusMenu: () => ({
    label: "Bruno St John",
    items: [{ label: "Set a status", onPress: mockEditStatus }],
    sheets: mockSheetsState,
  }),
}));
jest.mock("@/components/memberStatus/AccountStatusSheets", () => ({
  AccountStatusSheets: ({ state }: { state: unknown }) => {
    mockSheets.current = state;
    return null;
  },
}));
jest.mock("@/lib/auth", () => ({
  auth: {
    useActiveOrganization: () => ({ data: { id: "org-a", name: "Reintersect" } }),
    useListOrganizations: () => ({
      data: [
        { id: "org-a", name: "Reintersect" },
        { id: "org-b", name: "Sandbox" },
      ],
    }),
    useSession: () => ({ refetch: mockRefetchSession }),
    useActiveMember: () => ({ refetch: mockRefetchMember }),
    organization: { setActive: (args: { organizationId: string }) => mockSetActive(args) },
  },
}));

it("waits for session and member reconciliation before leaving the workspace switcher", async () => {
  const sessionRefresh = Promise.withResolvers<void>();
  const memberRefresh = Promise.withResolvers<void>();
  mockRefetchSession.mockReturnValueOnce(sessionRefresh.promise);
  mockRefetchMember.mockReturnValueOnce(memberRefresh.promise);
  render(<HomeToolbar />);

  const workspaces = mockDropdowns.current[m.common_labels_workspace()] ?? [];

  expect(workspaces.map((item) => item.label)).toContain("Sandbox");
  act(() => workspaces.find((item) => item.label === "Sandbox")?.onPress?.());
  await waitFor(() => expect(mockSetActive).toHaveBeenCalledWith({ organizationId: "org-b" }));
  await waitFor(() => expect(mockRefetchMember).toHaveBeenCalledTimes(1));
  expect(mockReplace).not.toHaveBeenCalled();

  await act(async () => sessionRefresh.resolve());
  expect(mockReplace).not.toHaveBeenCalled();

  await act(async () => memberRefresh.resolve());
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/"));
});

it("puts the account status menu under the viewer's name and hands its sheets the menu state", () => {
  render(<HomeToolbar />);

  const account = mockDropdowns.current["Bruno St John"] ?? [];

  expect(account.map((item) => item.label)).toEqual(["Set a status"]);
  account[0]?.onPress?.();
  expect(mockEditStatus).toHaveBeenCalledTimes(1);
  expect(mockSheets.current).toBe(mockSheetsState);
});
