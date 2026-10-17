/// <reference types="jest" />

import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { AgentShareSheet } from "./AgentShareSheet";

interface FakeSheetProps {
  visible: boolean;
  onDismiss?: () => void;
  children: ReactNode;
}

const mockUseQuery = jest.fn();
const mockMutation = jest.fn();
const mockOpenPublicLink = jest.fn();
const mockSheet: { props?: FakeSheetProps } = {};
const mockPublicLink = { link: undefined as unknown, ready: true, shareable: false };

jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: (query: unknown) => mockUseQuery(query),
  useZero: () => ({ mutate: mockMutation }),
}));
jest.mock("@reintersect/zero", () => ({
  queries: {
    orgs: { orgMembers: () => "members" },
    circles: { myCircles: () => "circles" },
  },
  mutators: { ai: {} },
}));
jest.mock("@reintersect/zero/helpers", () =>
  jest.requireActual("../../../../packages/zero/src/helpers/turnState"),
);
jest.mock("@reintersect/ui-react-native", () => ({
  Text: require("react-native").Text,
  Button: require("react-native").Pressable,
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
}));
jest.mock("@/components/native/NativeSheet", () => ({
  NativeSheet: (props: FakeSheetProps) => {
    mockSheet.props = props;
    return props.visible ? props.children : null;
  },
}));
jest.mock("@/hooks/publicLinks/usePublicLink", () => ({ usePublicLink: () => mockPublicLink }));
jest.mock("@/components/publicLinks/PublicLinkSheetProvider", () => ({
  usePublicLinkSheet: () => ({ open: mockOpenPublicLink }),
}));
jest.mock("@/components/native/TextField", () => ({
  TextField: (props: object) => {
    const { TextInput } = require("react-native");
    return <TextInput {...props} />;
  },
}));
jest.mock("@/lib/confirm", () => ({ confirmDestructive: jest.fn() }));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null, useIconColor: () => "#000000" }));
jest.mock("@/components/AvatarWrapper", () => ({ AvatarWrapper: () => null }));
jest.mock("@/lib/people", () => ({
  memberDisplayName: (user: { name: string } | undefined) => user?.name ?? "Unknown",
}));

const conversation = {
  id: "conversation",
  memberId: "owner",
  state: { id: "conversation", eventCount: 6 },
  member: { user: { name: "Owner" } },
  sharedWithMembers: [],
  sharedWithCircles: [],
};

const CHAT_SOURCE = {
  kind: "agentChat",
  conversationId: "conversation",
  ownerMemberId: "owner",
  eventCount: 6,
};

const renderSheet = ({ owner, onClose = jest.fn() }: { owner: boolean; onClose?: () => void }) =>
  render(
    <AgentShareSheet
      conversationId="conversation"
      conversation={conversation as never}
      myMemberId={owner ? "owner" : "self"}
      canEdit={owner}
      visible
      onClose={onClose}
      onLeft={jest.fn()}
    />,
  );

const publicRow = (state: string) => `${m.public_links_chat_row()}, ${state}`;

beforeEach(() => {
  mockUseQuery.mockReset();
  mockUseQuery.mockReturnValue([[], { type: "complete" }]);
  mockMutation.mockReset();
  mockOpenPublicLink.mockReset();
  mockSheet.props = undefined;
  mockPublicLink.link = undefined;
  mockPublicLink.ready = true;
  mockPublicLink.shareable = false;
});

it("never offers the owner or current member as an invite choice", () => {
  mockUseQuery.mockImplementation((query: string) =>
    query === "members"
      ? [
          [
            { id: "owner", user: { name: "Owner" } },
            { id: "self", user: { name: "Self" } },
            { id: "other", user: { name: "Other" } },
          ],
          { type: "complete" },
        ]
      : [[], { type: "complete" }],
  );

  const screen = render(
    <AgentShareSheet
      conversationId="conversation"
      conversation={conversation as never}
      myMemberId="self"
      canEdit
      visible
      onClose={jest.fn()}
      onLeft={jest.fn()}
    />,
  );

  fireEvent.changeText(screen.getByTestId("shareSearchInput"), "oth");

  expect(screen.getAllByTestId(/^agentShareCandidate-/)).toHaveLength(1);
  expect(screen.getByText("Other")).toBeTruthy();
  expect(screen.queryByText("Self")).toBeNull();
});

it("keeps a failed invite list retryable", async () => {
  mockUseQuery.mockImplementation((query: string) =>
    query === "members" ? [[], { type: "error" }] : [[], { type: "complete" }],
  );

  const screen = render(
    <AgentShareSheet
      conversationId="conversation"
      conversation={conversation as never}
      myMemberId="self"
      canEdit
      visible
      onClose={jest.fn()}
      onLeft={jest.fn()}
    />,
  );
  fireEvent.changeText(screen.getByTestId("shareSearchInput"), "e");
  const calls = mockUseQuery.mock.calls.length;
  fireEvent.press(screen.getByText("Retry"));

  await waitFor(() => expect(mockUseQuery.mock.calls.length).toBeGreaterThan(calls));
});

describe("public link row", () => {
  it("lets the owner open the public link sheet once the share sheet is gone", () => {
    const onClose = jest.fn();
    mockPublicLink.shareable = true;
    const screen = renderSheet({ owner: true, onClose });

    fireEvent.press(screen.getByRole("button", { name: publicRow(m.public_links_chat_row_off()) }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockOpenPublicLink).not.toHaveBeenCalled();

    act(() => mockSheet.props?.onDismiss?.());
    expect(mockOpenPublicLink).toHaveBeenCalledWith(CHAT_SOURCE, "chat_share");

    act(() => mockSheet.props?.onDismiss?.());
    expect(mockOpenPublicLink).toHaveBeenCalledTimes(1);
  });

  it("shows the owner that the link is on", () => {
    mockPublicLink.link = { id: "link-1" };
    mockPublicLink.shareable = true;
    const screen = renderSheet({ owner: true });

    expect(
      screen.getByRole("button", { name: publicRow(m.public_links_chat_row_on()) }),
    ).toBeTruthy();
  });

  it("tells participants the link is on without letting them change it", () => {
    mockPublicLink.link = { id: "link-1" };
    const screen = renderSheet({ owner: false });

    expect(screen.getByTestId("sharePublicLinkRow")).toBeTruthy();
    expect(screen.getByText(m.public_links_chat_row_on())).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: publicRow(m.public_links_chat_row_on()) }),
    ).toBeNull();
    fireEvent.press(screen.getByTestId("sharePublicLinkRow"));
    act(() => mockSheet.props?.onDismiss?.());
    expect(mockOpenPublicLink).not.toHaveBeenCalled();
  });

  it("shows participants nothing while the chat has no public link", () => {
    const screen = renderSheet({ owner: false });

    expect(screen.queryByTestId("sharePublicLinkRow")).toBeNull();
  });

  it("waits for the link to load before showing the owner an off row", () => {
    mockPublicLink.ready = false;
    mockPublicLink.shareable = true;
    const screen = renderSheet({ owner: true });

    expect(screen.queryByTestId("sharePublicLinkRow")).toBeNull();
  });
});
