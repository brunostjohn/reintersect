/// <reference types="jest" />

import type { ReactNode } from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { Pressable, Text } from "react-native";
import { DecisionPanel } from "./DecisionPanel";
import { PostDecisionProvider, usePostDecision } from "./PostDecisionProvider";

const mockMutate = jest.fn();
const mockToast = jest.fn();
const mockConfirm = jest.fn();
const mockPost: { current: Record<string, unknown> } = { current: {} };

jest.mock("@reintersect/database/zero/react", () => ({ useZero: () => ({ mutate: mockMutate }) }));
jest.mock("@reintersect/zero", () => ({
  mutators: { decision: { decide: (input: unknown) => input, remove: (input: unknown) => input } },
}));
jest.mock("@reintersect/tiptap/isomorphic", () => {
  const { Schema } = require("effect");
  return {
    buildDocFromText: (text: string) => ({ type: "doc", text }),
    trimJsonContent: (content: unknown) => content,
    plainTextFromContent: (content: { text?: string }) => content.text ?? "",
    JsonContentSchema: Schema.Struct({ type: Schema.String, text: Schema.optional(Schema.String) }),
  };
});
jest.mock("@reintersect/tiptap/react-native", () => ({ TiptapContent: () => null }));
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: require("react-native").View },
  FadeIn: { duration: () => undefined },
  useAnimatedStyle: () => ({}),
  withTiming: (value: unknown) => value,
}));
jest.mock("@reintersect/ui-react-native", () => ({
  Button: require("react-native").Pressable,
  Text: require("react-native").Text,
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
}));
jest.mock("@/components/native/Icon", () => ({
  Icon: ({ icon, tone }: { icon: { displayName?: string }; tone?: string }) => {
    const { Text: MockText } = require("react-native");
    return <MockText testID={`icon-${icon.displayName}`}>{tone ?? "secondary"}</MockText>;
  },
}));
jest.mock("@/components/AvatarWrapper", () => ({ AvatarWrapper: () => null }));
jest.mock("@/components/menus/NativeDropdown", () => ({
  NativeDropdown: ({
    items,
    children,
  }: {
    items: { label: string; onPress: () => void }[];
    children: ReactNode;
  }) => {
    const { Pressable: MockPressable, Text: MockText, View: MockView } = require("react-native");
    return (
      <MockView>
        {children}
        {items.map((item) => (
          <MockPressable key={item.label} onPress={item.onPress}>
            <MockText>{item.label}</MockText>
          </MockPressable>
        ))}
      </MockView>
    );
  },
}));
jest.mock("@/components/native/NativeSheet", () => ({
  NativeSheet: ({
    visible,
    title,
    confirm,
    children,
  }: {
    visible: boolean;
    title: string;
    confirm: { testID: string; label: string; onPress: () => void; disabled?: boolean };
    children: ReactNode;
  }) => {
    const { Pressable: MockPressable, Text: MockText, View: MockView } = require("react-native");
    return visible ? (
      <MockView>
        <MockText testID="sheetTitle">{title}</MockText>
        <MockPressable
          testID={confirm.testID}
          disabled={confirm.disabled}
          onPress={confirm.onPress}
        >
          <MockText>{confirm.label}</MockText>
        </MockPressable>
        {children}
      </MockView>
    ) : null;
  },
}));
jest.mock("@/components/posts/DecisionResources", () => ({ DecisionResources: () => null }));
jest.mock("@/hooks/useTheme", () => ({
  useResolvedScheme: () => "light",
  useTheme: () => ({ mutedForeground: "#8e8e93", primary: "#773aed", tertiary: "#c7c7cc" }),
}));
jest.mock("@/hooks/useTimestamp", () => ({ useTimestamp: () => "2h" }));
jest.mock("posthog-react-native", () => ({ useFeatureFlagResult: () => ({ enabled: true }) }));
jest.mock("@/components/posts/postContext", () => ({
  usePost: () => ({ post: mockPost.current }),
  useOptionalPost: () => mockPost.current,
  isInCircle: () => true,
}));
jest.mock("@/lib/analytics", () => ({ captureMobileEvent: jest.fn() }));
jest.mock("@/lib/confirm", () => ({
  confirmDestructive: (options: unknown) => mockConfirm(options),
}));
jest.mock("@/lib/constants", () => ({ dev: true }));
jest.mock("@/lib/member", () => ({ useMyMemberId: () => "member-1" }));
jest.mock("@/lib/posthog", () => ({ posthog: {} }));
jest.mock("@/lib/toast", () => ({ showToast: (...args: unknown[]) => mockToast(...args) }));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));

const NOW = Date.now();

const basePost = {
  id: "post-1",
  teamId: "circle-1",
  appStreamId: null,
  promotedAt: null,
  currentDecision: null,
  latestDecisionRun: null,
};

const run = (status: string, extra: Record<string, unknown> = {}) => ({
  id: "run-1",
  status,
  updatedAt: NOW,
  createdAt: NOW,
  requestedByMemberId: "member-2",
  requestedByMember: { user: { firstName: "Ada", lastName: "Lovelace" } },
  failureReason: null,
  resolutionNote: null,
  ...extra,
});

const decision = {
  id: "decision-1",
  postId: "post-1",
  titleText: "Ship the beta on Friday",
  document: { type: "doc", text: "Ship it" },
  createdAt: NOW,
  updatedAt: NOW,
  resolvedById: "member-2",
  resolvedBy: { user: { firstName: "Ada", lastName: "Lovelace" } },
  participants: [{ memberId: "member-2" }, { memberId: "member-3" }],
  resources: [],
  sourceRun: { commentCountAtResolve: 12 },
};

const Decide = () => {
  const decisions = usePostDecision();
  return (
    <Pressable testID="decide" onPress={() => decisions.open("decide")}>
      <Text>Decide</Text>
    </Pressable>
  );
};

const renderPanel = () =>
  render(
    <PostDecisionProvider>
      <DecisionPanel />
      <Decide />
    </PostDecisionProvider>,
  );

beforeEach(() => {
  mockMutate.mockReset();
  mockToast.mockReset();
  mockConfirm.mockReset();
  mockPost.current = { ...basePost };
});

it("renders nothing for a post with no decision and no run", () => {
  const screen = renderPanel();
  expect(screen.queryByTestId("decisionPanel")).toBeNull();
});

it("shows the stages and who started a run in progress", () => {
  mockPost.current = { ...basePost, latestDecisionRun: run("extracting") };
  const screen = renderPanel();
  expect(screen.queryByTestId("decisionRunStages")).toBeNull();
  fireEvent.press(screen.getByTestId("decisionRunToggle"));
  expect(screen.getByTestId("decisionRunStages")).toBeTruthy();
  expect(screen.getByText("Started by Ada Lovelace 2h.")).toBeTruthy();
});

it("cancels a run in progress without removing a decision", () => {
  mockMutate.mockReturnValue({
    client: Promise.resolve({ type: "success" }),
    server: Promise.resolve({ type: "success" }),
  });
  mockPost.current = { ...basePost, latestDecisionRun: run("gathering") };
  const screen = renderPanel();
  fireEvent.press(screen.getByTestId("decisionCancelButton"));
  expect(mockMutate).toHaveBeenCalledWith({
    postId: "post-1",
    expectedDecisionId: null,
    expectedDecisionRunId: "run-1",
  });
});

it("marks insufficient agreement with a dashed circle instead of an alert", () => {
  mockPost.current = { ...basePost, latestDecisionRun: run("insufficient") };
  const screen = renderPanel();
  expect(screen.getByTestId("icon-CircleDashed")).toBeTruthy();
  expect(screen.queryByTestId("icon-CircleAlert")).toBeNull();
});

it("retries a failed run with the previous note", () => {
  mockPost.current = {
    ...basePost,
    latestDecisionRun: run("failed", { resolutionNote: { type: "doc", text: "Focus on cost" } }),
  };
  const screen = renderPanel();
  expect(screen.getByTestId("icon-CircleAlert").props.children).toBe("secondary");
  fireEvent.press(screen.getByTestId("decisionRetryButton"));
  expect(screen.getByTestId("sheetTitle").props.children).toBe("Start a new decision attempt?");
  expect(screen.getByTestId("decisionNoteInput").props.value).toBe("Focus on cost");
});

it("shows the decision with its provenance and a native actions menu", () => {
  mockPost.current = {
    ...basePost,
    currentDecision: decision,
    latestDecisionRun: run("published"),
  };
  const screen = renderPanel();
  expect(screen.getByTestId("decisionTitle").props.children).toBe("Ship the beta on Friday");
  expect(screen.getByText("Based on 12 replies from 2 contributors")).toBeTruthy();
  expect(screen.getByText("Resolved by Ada Lovelace 2h")).toBeTruthy();
  fireEvent.press(screen.getByText("Update decision"));
  expect(screen.getByTestId("sheetTitle").props.children).toBe("Update this decision?");
  fireEvent.press(screen.getByText("Remove decision"));
  expect(mockConfirm).toHaveBeenCalledTimes(1);
});

it("docks the update status above a decision being revised", () => {
  mockPost.current = {
    ...basePost,
    currentDecision: decision,
    latestDecisionRun: run("composing"),
  };
  const screen = renderPanel();
  expect(screen.getByTestId("decisionUpdating")).toBeTruthy();
  expect(screen.getByTestId("decisionTitle")).toBeTruthy();
  expect(screen.queryByText("Update decision")).toBeNull();
});

it("keeps the resolution note open after server rejection", async () => {
  mockMutate.mockReturnValue({
    client: Promise.resolve({ type: "success" }),
    server: Promise.resolve({ type: "error", error: { message: "Rejected" } }),
  });
  const screen = renderPanel();
  fireEvent.press(screen.getByTestId("decide"));
  expect(screen.getByTestId("sheetTitle").props.children).toBe("Resolve this conversation?");
  fireEvent.changeText(screen.getByTestId("decisionNoteInput"), "The final call");
  fireEvent.press(screen.getByTestId("decisionConfirmButton"));
  await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1));
  expect(screen.getByTestId("decisionNoteInput").props.value).toBe("The final call");
  expect(screen.getByTestId("decisionConfirmButton")).toBeTruthy();
});
