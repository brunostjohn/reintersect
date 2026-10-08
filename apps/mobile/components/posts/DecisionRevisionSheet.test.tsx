/// <reference types="jest" />

import type { ReactNode } from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { DecisionRevisionSheet } from "./DecisionRevisionSheet";

const mockQueries: unknown[] = [];
const mockCapture = jest.fn();

jest.mock("@reintersect/zero", () => ({
  queries: {
    decisions: {
      byId: (args: unknown) => ({ kind: "byId", args }),
      nextForPost: (args: unknown) => ({ kind: "next", args }),
    },
  },
}));
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: (query: { kind: string; args: unknown } | undefined) => {
    mockQueries.push(query);
    if (query?.kind === "byId")
      return [
        {
          id: "old-decision",
          postId: "post-1",
          createdAt: 100,
          titleText: "Original choice",
          document: {
            type: "doc",
            content: [{ type: "paragraph", content: [{ type: "text", text: "Historical body" }] }],
          },
          resolvedById: "me",
          participants: [{ memberId: "me" }],
          post: { currentDecisionId: "new-decision" },
        },
        { type: "complete" },
      ];
    return [null, { type: "complete" }];
  },
}));
jest.mock("@reintersect/tiptap/isomorphic", () => ({
  JsonContentSchema: require("effect").Schema.Unknown,
}));
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: require("react-native").View },
  FadeIn: { duration: () => undefined },
  useAnimatedStyle: () => ({}),
  withTiming: (value: unknown) => value,
}));
jest.mock("@reintersect/tiptap/react-native", () => ({ TiptapContent: () => null }));
jest.mock("@reintersect/ui-react-native", () => ({
  Text: require("react-native").Text,
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
}));
jest.mock("@/lib/analytics", () => ({
  captureMobileEvent: (...args: unknown[]) => mockCapture(...args),
}));
jest.mock("@/lib/member", () => ({ useMyMemberId: () => "me" }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }),
}));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/components/AvatarWrapper", () => ({ AvatarWrapper: () => null }));
jest.mock("@/components/posts/DecisionResources", () => ({ DecisionResources: () => null }));
jest.mock("@/hooks/useTimestamp", () => ({ useTimestamp: () => "2h" }));
jest.mock("@/components/native/NativeSheet", () => ({
  NativeSheet: ({ visible, children }: { visible: boolean; children: ReactNode }) =>
    visible ? children : null,
}));

beforeEach(() => {
  mockQueries.length = 0;
  mockCapture.mockReset();
});

it("loads the saved revision, labels it superseded, and offers the current decision", async () => {
  const onSelect = jest.fn();
  const screen = render(
    <DecisionRevisionSheet
      decisionId="old-decision"
      postId="post-1"
      teamId="team-1"
      onClose={jest.fn()}
      onSelect={onSelect}
    />,
  );

  expect(mockQueries).toContainEqual({
    kind: "byId",
    args: { decisionId: "old-decision", postId: "post-1" },
  });
  expect(screen.getByText("Original choice")).toBeTruthy();
  expect(screen.getByText("Superseded by a newer decision")).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "View current decision" }));
  expect(onSelect).toHaveBeenCalledWith("new-decision");
  await waitFor(() =>
    expect(mockCapture).toHaveBeenCalledWith("decision_viewed", {
      decision_id: "old-decision",
      post_id: "post-1",
      target_circle_id: "team-1",
      is_resolver: true,
      is_participant: true,
      decision_surface: "timeline",
    }),
  );
});
