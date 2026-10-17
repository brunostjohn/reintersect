/// <reference types="jest" />

import type { ReactNode } from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { PostActionBar } from "./PostActionBar";

const mockCapture = jest.fn();
const mockMutate = jest.fn();
const mockOpenDecision = jest.fn();
const mockOpenExecute = jest.fn();
const mockState = {
  decisions: { available: true, decided: false, running: false },
  executeAvailable: true,
  inCircle: true,
  callItems: [{ label: "Start a call", icon: "phone", onPress: jest.fn() }],
  liveCall: undefined as { id: string } | undefined,
};

jest.mock("@paralleldrive/cuid2", () => ({ createId: () => "reaction-1" }));
jest.mock("@reintersect/database/zero/react", () => ({ useZero: () => ({ mutate: mockMutate }) }));
jest.mock("@reintersect/zero", () => ({
  mutators: {
    postReaction: { create: (input: unknown) => input, delete: (input: unknown) => input },
  },
}));
jest.mock("@/lib/runMutation", () => ({ runMutation: jest.fn() }));
jest.mock("@/lib/member", () => ({ useMyMemberId: () => "member-1" }));
jest.mock("@/components/reactions/ReactionList", () => ({ ReactionList: () => null }));
jest.mock("@/components/reactions/reactionActors", () => ({ teamReactionActor: jest.fn() }));
jest.mock("@/lib/analytics", () => ({
  captureMobileEvent: (...args: unknown[]) => mockCapture(...args),
}));
jest.mock("@/lib/haptics", () => ({ haptics: { tap: jest.fn() } }));
jest.mock("@/components/emoji/EmojiPickerProvider", () => ({
  useEmojiPicker: () => ({ pickEmoji: (apply: (emoji: string) => void) => apply("🎉") }),
}));
jest.mock("lucide-react-native", () => ({
  Bot: "Bot",
  Gavel: "Gavel",
  Phone: "Phone",
  SmilePlus: "SmilePlus",
}));
jest.mock("@/components/native/Icon", () => ({
  Icon: ({ icon, tone }: { icon: string; tone?: string }) => {
    const { Text: MockText } = require("react-native");
    return <MockText testID={`icon-${icon}`}>{tone}</MockText>;
  },
}));
jest.mock("@/components/menus/NativeDropdown", () => ({
  NativeDropdown: ({ label, children }: { label?: string; children: ReactNode }) => {
    const { Text: MockText, View: MockView } = require("react-native");
    return (
      <MockView>
        {label ? <MockText testID="callMenuLabel">{label}</MockText> : null}
        {children}
      </MockView>
    );
  },
}));
jest.mock("@/components/calls/useConversationCallItems", () => ({
  useConversationCallItems: () => mockState.callItems,
}));
jest.mock("@/components/calls/usePostCalls", () => ({
  usePostCalls: () => ({
    liveCall: mockState.liveCall,
    live: mockState.liveCall !== undefined,
    joinTarget: mockState.liveCall,
    nextScheduled: undefined,
    nowMs: 0,
  }),
}));
jest.mock("@/components/calls/callFormat", () => ({ formatScheduledPhrase: () => "Tomorrow" }));
jest.mock("@/components/posts/PostDecisionProvider", () => ({
  usePostDecision: () => ({ ...mockState.decisions, open: mockOpenDecision }),
}));
jest.mock("@/components/posts/PostExecuteSheet", () => ({
  usePostExecute: () => ({ available: mockState.executeAvailable, open: mockOpenExecute }),
  usePostExecuteAgentName: () => undefined,
}));
jest.mock("@/components/posts/postContext", () => ({
  usePost: () => ({
    post: { id: "post-1", teamId: "circle-1", team: { slug: "frens" } },
  }),
  isInCircle: () => mockState.inCircle,
}));
jest.mock("@/hooks/useAgentNoun", () => ({ useAgentNoun: () => ({ lower: "agent" }) }));

beforeEach(() => {
  mockCapture.mockReset();
  mockMutate.mockReset();
  mockOpenDecision.mockReset();
  mockOpenExecute.mockReset();
  mockState.decisions = { available: true, decided: false, running: false };
  mockState.executeAvailable = true;
  mockState.inCircle = true;
  mockState.liveCall = undefined;
  mockState.callItems = [{ label: "Start a call", icon: "phone", onPress: jest.fn() }];
});

it("shows react, decide, execute and call with web's accessible names", () => {
  const screen = render(<PostActionBar />);
  expect(screen.getByLabelText("Add reaction")).toBeTruthy();
  expect(screen.getByLabelText("Resolve this conversation")).toBeTruthy();
  expect(screen.getByLabelText("Execute with agent")).toBeTruthy();
  expect(screen.getByLabelText("Start a call")).toBeTruthy();
});

it("adds a reaction from the picker with web's analytics", () => {
  const screen = render(<PostActionBar />);
  fireEvent.press(screen.getByTestId("postActionReact"));
  expect(mockCapture).toHaveBeenCalledWith("post_reaction_selected", {
    action: "add",
    emoji: "🎉",
    post_id: "post-1",
    source: "reaction_picker",
    target_circle_id: "circle-1",
  });
});

it("opens the resolve sheet and the execute sheet from the bar", () => {
  const screen = render(<PostActionBar />);
  fireEvent.press(screen.getByTestId("postActionDecide"));
  fireEvent.press(screen.getByTestId("postActionExecute"));
  expect(mockOpenDecision).toHaveBeenCalledWith("decide");
  expect(mockOpenExecute).toHaveBeenCalledWith({ source: "actions_bar" });
});

it("labels decide as an update once the conversation is decided", () => {
  mockState.decisions = { ...mockState.decisions, decided: true };
  const screen = render(<PostActionBar />);
  expect(screen.getByLabelText("Update decision")).toBeTruthy();
});

it("marks decide while a decision is being worked on", () => {
  mockState.decisions = { ...mockState.decisions, running: true };
  const screen = render(<PostActionBar />);
  expect(screen.getByLabelText("Working on it…")).toBeTruthy();
  expect(screen.getByTestId("icon-Gavel").props.children).toBe("label");
});

it("hides actions the conversation can't use", () => {
  mockState.decisions = { ...mockState.decisions, available: false };
  mockState.inCircle = false;
  mockState.callItems = [];
  const screen = render(<PostActionBar />);
  expect(screen.getByTestId("postActionReact")).toBeTruthy();
  expect(screen.queryByTestId("postActionDecide")).toBeNull();
  expect(screen.queryByTestId("postActionExecute")).toBeNull();
  expect(screen.queryByTestId("postActionCall")).toBeNull();
});

it("marks a live call with web's dot on the phone", () => {
  const idle = render(<PostActionBar />);
  expect(idle.queryByTestId("postActionCallLive")).toBeNull();
  idle.unmount();

  mockState.liveCall = { id: "call-1" };
  const screen = render(<PostActionBar />);
  expect(screen.getByTestId("postActionCallLive")).toBeTruthy();
  expect(screen.getByTestId("icon-Phone").props.children).toBe("secondary");
});
