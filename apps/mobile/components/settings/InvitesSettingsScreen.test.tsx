/// <reference types="jest" />

import type { ReactNode } from "react";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import InvitesSettingsScreen from "@/app/(app)/settings/invites";

interface MockOutcome {
  invited: number;
  failedEmails: string[];
}

const mockResolve: { current: ((outcome: MockOutcome | null) => void) | null } = { current: null };

jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: () => [[], { type: "complete" }],
}));
jest.mock("@reintersect/zero", () => ({
  queries: { orgs: { orgMembers: () => "members", pendingInvitations: () => "invitations" } },
}));
jest.mock("@/hooks/useMe", () => ({ useMe: () => ({ isAdminOrOwner: true }) }));
jest.mock("@/lib/auth", () => ({
  auth: { useSession: () => ({ data: { user: { email: "me@example.com" } } }) },
}));
jest.mock("@/components/settings/InviteRow", () => ({ InviteRow: () => null }));
jest.mock("@/hooks/settings/useInviteActions", () => ({
  useInviteActions: () => {
    const React = require("react") as typeof import("react");
    const [sending, setSending] = React.useState(false);
    return {
      cancelInvite: jest.fn(),
      resendInvite: jest.fn(),
      rowBusy: false,
      sendInvites: async () => {
        setSending(true);
        try {
          return await new Promise<MockOutcome | null>((resolve) => {
            mockResolve.current = resolve;
          });
        } finally {
          setSending(false);
        }
      },
      sending,
    };
  },
}));
jest.mock("@/components/settings/SettingsScaffold", () => ({
  SettingsScaffold: ({ children }: { children: ReactNode }) => {
    const { View } = require("react-native") as typeof import("react-native");
    return <View>{children}</View>;
  },
  SettingsFieldLabel: ({ children }: { children: ReactNode }) => {
    const { View } = require("react-native") as typeof import("react-native");
    return <View>{children}</View>;
  },
  SettingsSectionLabel: ({ children }: { children: ReactNode }) => {
    const { View } = require("react-native") as typeof import("react-native");
    return <View>{children}</View>;
  },
  SettingsCard: ({ children }: { children: ReactNode }) => {
    const { View } = require("react-native") as typeof import("react-native");
    return <View>{children}</View>;
  },
  SettingsRowDivider: () => null,
}));
jest.mock("@reintersect/ui-react-native", () => ({
  ...jest.requireActual<object>("@reintersect/ui-react-native/theme"),
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
  Button: require("react-native").Pressable,
  Icon: () => null,
  Input: require("react-native").TextInput,
  Text: require("react-native").Text,
}));
jest.mock("@/components/EmptyState", () => ({ EmptyState: () => null }));

it("retains an invite after rejection and locks the fields until the request settles", async () => {
  mockResolve.current = null;
  const screen = render(<InvitesSettingsScreen />);
  fireEvent.changeText(screen.getByTestId("settingsInviteEmailInput"), "friend@example.com");
  fireEvent.press(screen.getByTestId("settingsSendInviteButton"));

  expect(screen.getByTestId("settingsInviteEmailInput").props.editable).toBe(false);

  await act(async () => {
    mockResolve.current?.(null);
    await Promise.resolve();
  });
  await waitFor(() =>
    expect(screen.getByTestId("settingsInviteEmailInput").props.editable).toBe(true),
  );
  expect(screen.getByTestId("settingsInviteEmailInput").props.value).toBe("friend@example.com");

  fireEvent.press(screen.getByTestId("settingsSendInviteButton"));
  await act(async () => {
    mockResolve.current?.({ invited: 1, failedEmails: [] });
    await Promise.resolve();
  });
  await waitFor(() => expect(screen.getByTestId("settingsInviteEmailInput").props.value).toBe(""));
});
