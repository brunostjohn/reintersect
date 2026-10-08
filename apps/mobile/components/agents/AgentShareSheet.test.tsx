/// <reference types="jest" />

import type { ReactNode } from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { AgentShareSheet } from "./AgentShareSheet";

const mockUseQuery = jest.fn();
const mockMutation = jest.fn();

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
jest.mock("@reintersect/ui-react-native", () => ({
  Text: require("react-native").Text,
  Button: require("react-native").Pressable,
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
}));
jest.mock("@/components/native/NativeSheet", () => ({
  NativeSheet: ({ visible, children }: { visible: boolean; children: ReactNode }) =>
    visible ? children : null,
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
  member: { user: { name: "Owner" } },
  sharedWithMembers: [],
  sharedWithCircles: [],
};

beforeEach(() => {
  mockUseQuery.mockReset();
  mockMutation.mockReset();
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
