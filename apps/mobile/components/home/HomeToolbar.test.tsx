/// <reference types="jest" />

import type { ReactNode } from "react";
import { act, render, waitFor } from "@testing-library/react-native";
import { HomeToolbar } from "./HomeToolbar";

const mockReplace = jest.fn();
const mockSetActive = jest.fn(async (_args: { organizationId: string }) => ({ error: null }));
const mockRefetchSession = jest.fn(() => Promise.resolve());
const mockRefetchMember = jest.fn(() => Promise.resolve());
const mockDropdownItems: { current: { label: string; onPress: () => void }[] } = { current: [] };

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
jest.mock("@/components/menus/NativeDropdown", () => ({
  NativeDropdown: ({ items }: { items: { label: string; onPress: () => void }[] }) => {
    mockDropdownItems.current = items;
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

  expect(mockDropdownItems.current.map((item) => item.label)).toContain("Sandbox");
  act(() => mockDropdownItems.current.find((item) => item.label === "Sandbox")?.onPress());
  await waitFor(() => expect(mockSetActive).toHaveBeenCalledWith({ organizationId: "org-b" }));
  await waitFor(() => expect(mockRefetchMember).toHaveBeenCalledTimes(1));
  expect(mockReplace).not.toHaveBeenCalled();

  await act(async () => sessionRefresh.resolve());
  expect(mockReplace).not.toHaveBeenCalled();

  await act(async () => memberRefresh.resolve());
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/"));
});
