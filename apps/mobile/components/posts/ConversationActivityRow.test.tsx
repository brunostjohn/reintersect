/// <reference types="jest" />

import { m } from "@reintersect/copy/messages";
import { fireEvent, render } from "@testing-library/react-native";
import { ConversationActivityRow } from "./ConversationActivityRow";

const mockPush = jest.fn();
const mockCalls = { enabled: true };

jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@reintersect/database/ulid", () => ({
  decodeUlidTime: () => 1_700_000_000_000,
  sortPathRootId: (sortPath: string) => sortPath.slice(0, 26),
}));
jest.mock("@reintersect/tiptap/isomorphic", () => ({
  plainTextFromContent: () => "Source discussion",
}));
jest.mock("@reintersect/ui-react-native", () => ({
  EmojiText: require("react-native").Text,
  Text: require("react-native").Text,
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
}));
jest.mock("@/components/AvatarWrapper", () => ({ AvatarWrapper: () => null }));
jest.mock("@/components/calls/useCallsEnabled", () => ({
  useCallsEnabled: () => mockCalls.enabled,
}));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/components/posts/compactTime", () => ({ useCompactTimeAgo: () => "5m ago" }));
jest.mock("@/components/posts/DecisionRevisionSheet", () => ({
  DecisionRevisionSheet: ({ decisionId }: { decisionId: string }) => {
    const { Text } = require("react-native");
    return <Text testID="historicalDecision">{decisionId}</Text>;
  },
}));
jest.mock("@/components/posts/PostSkeletons", () => ({ ReplySkeleton: () => null }));
jest.mock("@/components/posts/ReplyCard", () => ({ ReplyCard: () => null }));
jest.mock("@/hooks/useAgentNoun", () => ({
  useAgentNoun: () => ({ indefinite: "an agent", title: "Agent" }),
}));
jest.mock("@/lib/member", () => ({ useMyMemberId: () => "me" }));
jest.mock("@/lib/people", () => ({ memberDisplayName: () => "Ada" }));

type Event = Parameters<typeof ConversationActivityRow>[0]["event"];

const event = (kind: Event["kind"], relations: Record<string, unknown> = {}) =>
  ({
    id: "01HGC4R9AB0000000000000000",
    kind,
    actorMemberId: "member-1",
    actorMember: { user: { firstName: "Ada" } },
    ...relations,
  }) as Event;

const row = (item: Event) => (
  <ConversationActivityRow event={item} postId="post-1" teamId="team-1" />
);

beforeEach(() => {
  mockPush.mockReset();
  mockCalls.enabled = true;
});

it("opens the authorized mention source and referenced reply", () => {
  const screen = render(
    row(
      event("postMentioned", {
        sourcePost: { id: "source-1", title: { type: "doc" } },
        sourceComment: { id: "reply-1" },
      }),
    ),
  );

  fireEvent.press(screen.getByRole("link", { name: "Source discussion" }));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/conversation/[id]",
    params: { id: "source-1", replyId: "reply-1" },
  });
});

it.each(["postResolved", "postDecisionUpdated"] as const)(
  "opens the saved %s decision revision",
  (kind) => {
    const screen = render(row(event(kind, { decisionId: "old-decision-1" })));
    fireEvent.press(screen.getByRole("button", { name: "View decision" }));
    expect(screen.getByTestId("historicalDecision").props.children).toBe("old-decision-1");
  },
);

it("drops the open decision when the row is reused for another decision event", () => {
  const screen = render(row(event("postResolved", { decisionId: "old-decision-1" })));

  fireEvent.press(screen.getByRole("button", { name: "View decision" }));
  expect(screen.getByTestId("historicalDecision").props.children).toBe("old-decision-1");

  screen.rerender(
    row(
      event("postDecisionUpdated", {
        id: "01HGC4R9AB0000000000000001",
        decisionId: "old-decision-2",
      }),
    ),
  );
  expect(screen.queryByTestId("historicalDecision")).toBeNull();
});

it("links an execution event to its agent conversation like web's activity line", () => {
  const screen = render(
    row(
      event("agentExecutionStarted", {
        agentConversation: { id: "run-1", title: "Summarize launch" },
      }),
    ),
  );

  expect(screen.getByText("· 5m ago")).toBeTruthy();
  fireEvent.press(screen.getByRole("link", { name: "an agent" }));
  expect(mockPush).toHaveBeenCalledWith("/agent/run-1");
});

it("opens the recap from a call topic like the web pane's call topic line", () => {
  const label = m.circle_chat_pane_call_topic_titled({ title: "Backend standup" });
  const screen = render(
    row(
      event("callTopic", {
        actorMemberId: null,
        call: { id: "call-1", postId: "post-9", title: "Backend standup" },
      }),
    ),
  );

  fireEvent.press(screen.getByRole("link", { name: label }));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/call/[callId]/summary",
    params: { callId: "call-1", source: "timeline" },
  });
});

it("shows an untitled call topic as plain text when the call has no conversation", () => {
  const screen = render(
    row(event("callTopic", { call: { id: "call-1", postId: null, title: null } })),
  );

  expect(screen.getByText(m.circle_chat_pane_call_topic())).toBeTruthy();
  expect(screen.queryByRole("link")).toBeNull();
});

it("keeps the call topic unlinked while calls are off", () => {
  mockCalls.enabled = false;
  const screen = render(
    row(event("callTopic", { call: { id: "call-1", postId: "post-9", title: "Standup" } })),
  );

  expect(screen.getByText(m.circle_chat_pane_call_topic_titled({ title: "Standup" }))).toBeTruthy();
  expect(screen.queryByRole("link")).toBeNull();
});
