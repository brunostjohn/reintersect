/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ChatNeighbour, ConversationMark } from "@/components/chat/model/chatGrouping";
import type { MessageOptions } from "@/components/chat/model/chatRowFixtures";
import type { ChatMessageRowProps } from "./ChatMessageRow";
import type { ChatRowCallbacks, ChatRowFlash, ChatRowSlots } from "./types";
import { m } from "@reintersect/copy/messages";
import { render, within } from "@testing-library/react-native";
import { Text, View } from "react-native";
import {
  type FixturePerson,
  memberIdOf,
  messageSource,
} from "@/components/chat/model/chatRowFixtures";
import { messageRow } from "@/components/chat/model/rows";
import { ChatRowView } from "./ChatRowView";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("@/components/chat/model/jestMocks").effectSchemaMock(),
);
jest.mock("@reintersect/zero/helpers", () =>
  jest.requireActual("@/components/chat/model/jestMocks").zeroHelpersMock(),
);
jest.mock("@reintersect/tiptap/isomorphic", () =>
  jest.requireActual("@/components/chat/model/jestMocks").tiptapIsomorphicMock(),
);
jest.mock("@reintersect/tiptap/isomorphic/validators", () =>
  jest.requireActual("@/components/chat/model/jestMocks").tiptapValidatorsMock(),
);
jest.mock("@reintersect/ui-react-native", () => jest.requireActual("./rowsJestMocks").uiMock());
jest.mock("./ChatMessageRow", () => ({
  ChatMessageRow: ({ row, grouped, chip, isReplyTarget, flash }: ChatMessageRowProps) => {
    const { Text: MockText } = require("react-native");
    const state = [
      grouped ? "grouped" : "first",
      chip === null ? "no chip" : `chip ${chip.title}`,
      isReplyTarget ? "reply target" : "not replying",
      flash === null ? "still" : `flash ${flash.kind}`,
    ];

    return <MockText testID={`message-${row.messageId}`}>{state.join(", ")}</MockText>;
  },
}));
jest.mock("./ChatAnchorRow", () => ({ ChatAnchorRow: () => null }));
jest.mock("./ChatCallRow", () => ({ ChatCallRow: () => null }));
jest.mock("./ChatSystemRow", () => ({ ChatSystemRow: () => null }));
jest.mock("@/hooks/useTheme", () => ({
  useResolvedScheme: () => "light",
  useTheme: () => jest.requireActual("@reintersect/ui-react-native/theme").THEME.light,
}));

const KAI: FixturePerson = { id: "kai", name: "Kai Brennan", kind: "member" };
const CONTEXT = { viewerId: memberIdOf("theo"), teamSlug: "launch" };
const AT = Date.parse("2026-10-05T09:00:00.000Z");

const message = (id: string, overrides: Partial<MessageOptions> = {}) =>
  messageRow(
    messageSource({
      id,
      person: KAI,
      text: id,
      createdAt: AT,
      postId: null,
      filing: "machine",
      ...overrides,
    }),
    { ...CONTEXT, entryId: `entry-${id}` },
  );

const CALLBACKS: ChatRowCallbacks = {
  onPressAuthor: jest.fn(),
  onPressReplyTarget: jest.fn(),
  onToggleReaction: jest.fn(),
  onAddReaction: jest.fn(),
  onOpenConversation: jest.fn(),
  onPressStatus: jest.fn(),
  onJoinCall: jest.fn(),
  onOpenSummary: jest.fn(),
};

interface ViewOptions {
  readonly row: ReturnType<typeof message>;
  readonly previous: ChatNeighbour;
  readonly mark?: ConversationMark;
  readonly isFirstUnread?: boolean;
  readonly replyTargetId?: string | null;
  readonly flash?: ChatRowFlash | null;
  readonly slots?: ChatRowSlots;
}

const view = ({
  row,
  previous,
  mark = "none",
  isFirstUnread = false,
  replyTargetId = null,
  flash = null,
  slots,
}: ViewOptions) =>
  render(
    <ChatRowView
      row={row}
      previous={previous}
      mark={mark}
      isFirstUnread={isFirstUnread}
      callbacks={CALLBACKS}
      replyTargetId={replyTargetId}
      flash={flash}
      now={AT}
      slots={slots}
    />,
  );

describe("ChatRowView", () => {
  it("opens the history with a day separator", () => {
    const screen = view({ row: message("first"), previous: undefined });

    expect(screen.getByText(m.circle_chat_stream_day_today())).toBeTruthy();
    expect(screen.getByTestId("message-first").props.children).toContain("first,");
  });

  it("groups a follow-up from the same author without a separator", () => {
    const screen = view({
      row: message("second", { createdAt: AT + 60_000 }),
      previous: message("first"),
    });

    expect(screen.queryByTestId("chatDaySeparator")).toBeNull();
    expect(screen.getByTestId("message-second").props.children).toContain("grouped");
  });

  it("breaks the group and shows New at the first unread message", () => {
    const screen = view({
      row: message("second", { createdAt: AT + 60_000 }),
      previous: message("first"),
      isFirstUnread: true,
    });

    expect(screen.getByLabelText(m.circle_chat_stream_unread_label())).toBeTruthy();
    expect(screen.getByTestId("message-second").props.children).toContain("first,");
  });

  it("starts a new day after midnight", () => {
    const screen = view({
      row: message("tomorrow", { createdAt: AT + 86_400_000 }),
      previous: message("first"),
    });

    expect(screen.getByTestId("chatDaySeparator")).toBeTruthy();
  });

  it("passes the reply target and only this row's flash", () => {
    const row = message("first");
    const mine = view({
      row,
      previous: undefined,
      replyTargetId: "first",
      flash: { key: "first", id: 1, kind: "navigation" },
    });
    const other = view({
      row,
      previous: undefined,
      flash: { key: "someone-else", id: 2, kind: "permalink" },
    });

    expect(mine.getByTestId("message-first").props.children).toContain("reply target");
    expect(mine.getByTestId("message-first").props.children).toContain("flash navigation");
    expect(other.getByTestId("message-first").props.children).toContain("still");
  });

  it("leaves proactive messages to the proactive slot", () => {
    const row = {
      ...message("note"),
      proactive: {
        id: "proactive-1",
        case: "answerable" as const,
        citationMessageIds: [],
        decision: null,
        related: null,
        dismissed: false,
        feedback: null,
      },
    };
    const screen = view({
      row,
      previous: undefined,
      slots: { renderProactive: (proactive) => <Text>{`proactive ${proactive.messageId}`}</Text> },
    });

    expect(screen.getByText("proactive note")).toBeTruthy();
    expect(screen.queryByTestId("message-note")).toBeNull();
  });

  it("wraps only the message row, below the day separator and New", () => {
    const screen = view({
      row: message("first"),
      previous: undefined,
      isFirstUnread: true,
      slots: {
        wrapMessage: (wrapped, node) => <View testID={`wrapped-${wrapped.messageId}`}>{node}</View>,
      },
    });
    const wrapper = screen.getByTestId("wrapped-first");

    expect(within(wrapper).getByTestId("message-first")).toBeTruthy();
    expect(within(wrapper).queryByTestId("chatDaySeparator")).toBeNull();
    expect(within(wrapper).queryByTestId("chatUnreadDivider")).toBeNull();
    expect(screen.getByTestId("chatDaySeparator")).toBeTruthy();
    expect(screen.getByTestId("chatUnreadDivider")).toBeTruthy();
  });
});
