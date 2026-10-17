/// <reference types="jest" />

import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { InviteSheet } from "./InviteSheet";

interface MockOutcome {
  invited: number;
  failedEmails: string[];
}

interface MockSheetAction {
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
  label: string;
}

const mockResolve: { current: ((outcome: MockOutcome | null) => void) | null } = { current: null };
const mockSendInvites = jest.fn();
const mockAddToCircle = jest.fn((_options: { teamSlug: string; memberIds: string[] }) => undefined);
const mockShowToast = jest.fn();
const mockRows: Record<string, unknown> = {};

jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: (query: string | false) => [
    query === false ? undefined : mockRows[query],
    { type: "complete" },
  ],
}));
jest.mock("@reintersect/zero", () => ({
  queries: {
    orgs: { orgMembers: () => "members", pendingInvitations: () => "pending" },
    circles: { byId: () => "circle" },
  },
}));
jest.mock("@/lib/auth", () => ({
  auth: { useSession: () => ({ data: { user: { email: "me@example.com" } } }) },
}));
jest.mock("@/lib/toast", () => ({ showToast: (toast: unknown) => mockShowToast(toast) }));
jest.mock("@/lib/haptics", () => ({ haptics: { success: jest.fn(), error: jest.fn() } }));
jest.mock("./useAddToCircle", () => ({
  useAddToCircle: () => ({
    addToCircle: (options: { teamSlug: string; memberIds: string[] }) => mockAddToCircle(options),
  }),
}));
jest.mock("./useInviteMutations", () => ({
  useInviteMutations: () => {
    const React = require("react") as typeof import("react");
    const [sending, setSending] = React.useState(false);

    return {
      sending,
      sendInvites: async (options: unknown) => {
        mockSendInvites(options);
        setSending(true);
        try {
          return await new Promise<MockOutcome | null>((resolve) => {
            mockResolve.current = resolve;
          });
        } finally {
          setSending(false);
        }
      },
    };
  },
}));
jest.mock("@/components/native/NativeSheet", () => ({
  NativeSheet: ({ confirm, children }: { confirm: MockSheetAction; children: ReactNode }) => {
    const { Pressable, Text, View } = require("react-native") as typeof import("react-native");
    return (
      <View>
        <Pressable testID={confirm.testID} disabled={confirm.disabled} onPress={confirm.onPress}>
          <Text>{confirm.label}</Text>
        </Pressable>
        {children}
      </View>
    );
  },
}));
jest.mock("@reintersect/ui-react-native", () => ({
  ...jest.requireActual<object>("@reintersect/ui-react-native/theme"),
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
  Icon: () => null,
  Text: require("react-native").Text,
}));

const NO_TARGET = { landingPath: undefined, circleId: undefined };

const typeAndSend = (screen: ReturnType<typeof render>, email: string) => {
  fireEvent.changeText(screen.getByTestId("settingsInviteEmailInput"), email);
  fireEvent.press(screen.getByTestId("settingsSendInviteButton"));
};

beforeEach(() => {
  mockResolve.current = null;
  mockSendInvites.mockClear();
  mockAddToCircle.mockClear();
  mockShowToast.mockClear();
  mockRows.members = [{ id: "member-2", user: { email: "teammate@example.com" } }];
  mockRows.pending = [];
  mockRows.circle = undefined;
});

it("retains an invite after a failed send and locks the field until the request settles", async () => {
  const onClose = jest.fn();
  const screen = render(<InviteSheet visible target={NO_TARGET} onClose={onClose} />);

  typeAndSend(screen, "friend@example.com");

  await waitFor(() =>
    expect(screen.getByTestId("settingsInviteEmailInput").props.editable).toBe(false),
  );
  await act(async () => {
    mockResolve.current?.(null);
    await Promise.resolve();
  });
  await waitFor(() =>
    expect(screen.getByTestId("settingsInviteEmailInput").props.editable).toBe(true),
  );
  expect(screen.getByTestId("settingsInviteEmailInput").props.value).toBe("friend@example.com");
  expect(onClose).not.toHaveBeenCalled();

  fireEvent.press(screen.getByTestId("settingsSendInviteButton"));
  await act(async () => {
    mockResolve.current?.({ invited: 1, failedEmails: [] });
    await Promise.resolve();
  });
  await waitFor(() => expect(screen.getByTestId("settingsInviteEmailInput").props.value).toBe(""));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(mockSendInvites).toHaveBeenLastCalledWith({
    emails: ["friend@example.com"],
    landingPath: undefined,
    circleId: undefined,
  });
});

it("adds an existing workspace member to a private target circle instead of inviting them", async () => {
  const onClose = jest.fn();
  mockRows.circle = {
    id: "circle-1",
    slug: "design",
    visibility: "private",
    name: "Design",
    emoji: "🎨",
  };
  const screen = render(
    <InviteSheet
      visible
      target={{ landingPath: undefined, circleId: "circle-1" }}
      onClose={onClose}
    />,
  );

  typeAndSend(screen, "teammate@example.com");

  await waitFor(() =>
    expect(mockAddToCircle).toHaveBeenCalledWith({ teamSlug: "design", memberIds: ["member-2"] }),
  );
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(mockSendInvites).not.toHaveBeenCalled();
  expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ kind: "success" }));
});

it("still rejects existing workspace members when the target circle is public", async () => {
  mockRows.circle = {
    id: "circle-1",
    slug: "general",
    visibility: "public",
    name: "General",
    emoji: "👋",
  };
  const screen = render(
    <InviteSheet
      visible
      target={{ landingPath: undefined, circleId: "circle-1" }}
      onClose={jest.fn()}
    />,
  );

  typeAndSend(screen, "teammate@example.com");

  await waitFor(() =>
    expect(
      screen.getByText(
        m.mobile_settings_invite_error_workspace_member({ email: "teammate@example.com" }),
      ),
    ).toBeTruthy(),
  );
  expect(mockAddToCircle).not.toHaveBeenCalled();
  expect(mockSendInvites).not.toHaveBeenCalled();
});
