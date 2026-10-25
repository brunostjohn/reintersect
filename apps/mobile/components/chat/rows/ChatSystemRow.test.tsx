/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ChatCallEvent } from "@/components/chat/model/chatCallEvent";
import type {
  ChatCallState,
  ChatSystemEvent,
  ChatSystemRow as Row,
} from "@/components/chat/model/types";
import type { ChatMoveRequest, ChatRowCallbacks, ChatRowLookups } from "./types";
import { m } from "@reintersect/copy/messages";
import { fireEvent, render } from "@testing-library/react-native";
import { type FixturePerson, memberIdOf, memberRow } from "@/components/chat/model/chatRowFixtures";
import { memberAuthor } from "@/components/chat/model/rowLabels";
import { ChatSystemRow } from "./ChatSystemRow";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("@/components/chat/model/jestMocks").effectSchemaMock(),
);
jest.mock("@reintersect/tiptap/isomorphic", () =>
  jest.requireActual("@/components/chat/model/jestMocks").tiptapIsomorphicMock(),
);
jest.mock("@reintersect/tiptap/isomorphic/validators", () =>
  jest.requireActual("@/components/chat/model/jestMocks").tiptapValidatorsMock(),
);
jest.mock("@reintersect/zero/mutations", () =>
  jest.requireActual("@/components/chat/model/jestMocks").zeroMutationsMock(),
);
jest.mock("@reintersect/ui-react-native", () => jest.requireActual("./rowsJestMocks").uiMock());
jest.mock("react-native-reanimated", () => jest.requireActual("./rowsJestMocks").reanimatedMock());
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/components/menus/NativeDropdown", () => ({
  NativeDropdown: jest.requireActual("./rowsJestMocks").childrenMock,
}));
jest.mock("@/components/calls/CallRsvp", () => ({
  CallRsvpChoices: () => {
    const { Text } = require("react-native");
    return <Text testID="rsvpChoices" />;
  },
  CallRsvpSummary: () => {
    const { Text } = require("react-native");
    return <Text testID="rsvpSummary" />;
  },
}));
jest.mock("@/lib/apolloCdn", () =>
  jest.requireActual("@/components/chat/model/jestMocks").apolloCdnMock(),
);
jest.mock("@/lib/member", () => ({ useMyMemberId: () => "member-theo" }));
jest.mock("@/components/calls/useNow", () => ({
  useNow: () => Date.parse("2026-10-11T09:00:00.000Z"),
}));

const KAI: FixturePerson = { id: "kai", name: "Kai Brennan", kind: "member" };
const THEO: FixturePerson = { id: "theo", name: "Theo Lindqvist", kind: "member" };
const VIEWER = memberIdOf("theo");
const AT = Date.parse("2026-10-11T09:00:00.000Z");

const author = (person: FixturePerson) =>
  memberAuthor(memberRow(person), { memberId: memberIdOf(person.id), viewerId: VIEWER });

const system = (event: ChatSystemEvent, from: FixturePerson = KAI): Row => ({
  kind: "system",
  entryId: "dm-1",
  messageId: "dm-1",
  createdAt: AT,
  author: author(from),
  event,
  conversation: null,
});

const callState = (overrides: Partial<ChatCallState> = {}): ChatCallState => ({
  status: "ended",
  ringOutcome: null,
  startedAt: AT,
  durationSeconds: 600,
  headline: null,
  ...overrides,
});

const callEvent = (phase: ChatCallEvent["phase"], call: ChatCallState | null): ChatCallEvent => ({
  kind: "call",
  callId: "call-1",
  phase,
  partnerMemberId: memberIdOf("kai"),
  call,
});

const callbacks = (): ChatRowCallbacks => ({
  onPressAuthor: jest.fn(),
  onPressReplyTarget: jest.fn(),
  onToggleReaction: jest.fn(),
  onAddReaction: jest.fn(),
  onOpenConversation: jest.fn(),
  onPressStatus: jest.fn(),
  onJoinCall: jest.fn(),
  onOpenSummary: jest.fn(),
  onJoinDmCall: jest.fn(),
  onOpenDmRecap: jest.fn(),
  onCallBack: jest.fn(),
  onAnswerMove: jest.fn(),
  onOpenMovedConversation: jest.fn(),
});

const MOVE_REQUEST: ChatMoveRequest = {
  status: "pending",
  partnerMemberId: VIEWER,
  title: "Offsite dates",
  preview: [
    { messageId: "dm-0", authorMemberId: memberIdOf("kai"), createdAt: AT, text: "Lisbon?" },
  ],
  team: { name: "Launch", emoji: "🚀", slug: "launch" },
};

const moveLookups = (request: ChatMoveRequest): ChatRowLookups => ({
  moveRequest: () => ({ request, missing: false }),
  canAnswerMove: true,
});

describe("ChatSystemRow calls", () => {
  it("offers a call back on a call the viewer missed", () => {
    const handlers = callbacks();
    const event = callEvent("missed", callState({ ringOutcome: "missed", durationSeconds: null }));
    const screen = render(<ChatSystemRow row={system(event)} flash={null} callbacks={handlers} />);

    expect(screen.getByText(m.calls_dm_ring_missed())).toBeTruthy();

    fireEvent.press(screen.getByText(m.calls_dm_ring_call_back()));

    expect(handlers.onCallBack).toHaveBeenCalledWith(event);
  });

  it("says no answer and offers to call again to the caller", () => {
    const event = callEvent("missed", callState({ ringOutcome: "missed", durationSeconds: null }));
    const screen = render(
      <ChatSystemRow row={system(event, THEO)} flash={null} callbacks={callbacks()} />,
    );

    expect(screen.getByText(m.calls_dm_no_answer())).toBeTruthy();
    expect(screen.getByText(m.calls_dm_call_again())).toBeTruthy();
  });

  it("tells the callee they declined, with no action", () => {
    const event = callEvent("ended", callState({ ringOutcome: "declined", durationSeconds: null }));
    const screen = render(
      <ChatSystemRow row={system(event)} flash={null} callbacks={callbacks()} />,
    );

    expect(screen.getByText(m.calls_dm_row_declined_callee())).toBeTruthy();
    expect(screen.queryByTestId("chatCallEventCallBack")).toBeNull();
  });

  it("joins a live call", () => {
    const handlers = callbacks();
    const live = callEvent("started", callState({ status: "live", durationSeconds: null }));
    const screen = render(<ChatSystemRow row={system(live)} flash={null} callbacks={handlers} />);

    fireEvent.press(screen.getByText(m.circle_chat_stream_call_join()));

    expect(handlers.onJoinDmCall).toHaveBeenCalledWith(live);
  });

  it("shows how long an ended call lasted", () => {
    const screen = render(
      <ChatSystemRow
        row={system(callEvent("ended", callState()))}
        flash={null}
        callbacks={callbacks()}
      />,
    );

    expect(screen.getByText(m.circle_chat_stream_call_ended({ count: 10 }))).toBeTruthy();
    expect(screen.queryByTestId("chatCallEventJoin")).toBeNull();
  });

  it("opens the recap with its headline", () => {
    const handlers = callbacks();
    const event = callEvent("recap", callState({ headline: "Venue booked" }));
    const screen = render(<ChatSystemRow row={system(event)} flash={null} callbacks={handlers} />);

    expect(screen.getByText(m.dms_chat_call_recap())).toBeTruthy();
    expect(screen.getByText("Venue booked")).toBeTruthy();

    fireEvent.press(screen.getByText(m.circle_chat_stream_call_summary()));

    expect(handlers.onOpenDmRecap).toHaveBeenCalledWith(event);
  });

  it("shows a planned call with its title and the invitee's answers", () => {
    const event = callEvent("scheduled", null);
    const screen = render(
      <ChatSystemRow
        row={system(event)}
        flash={null}
        callbacks={callbacks()}
        lookups={{ plannedCall: () => undefined }}
      />,
    );

    expect(screen.getByText(m.circle_chat_stream_call_untitled({ noun: "call" }))).toBeTruthy();
    expect(screen.getByTestId("rsvpChoices")).toBeTruthy();
    expect(screen.queryByTestId("chatPlannedCallJoin")).toBeNull();
  });
});

describe("ChatSystemRow moves", () => {
  const moveEvent: Extract<ChatSystemEvent, { kind: "moveRequest" }> = {
    kind: "moveRequest",
    moveRequestId: "move-1",
    teamId: "team-1",
    messageCount: 3,
    counterpart: author(THEO),
  };

  it("asks the partner to approve or decline", () => {
    const handlers = callbacks();
    const screen = render(
      <ChatSystemRow
        row={system(moveEvent)}
        flash={null}
        callbacks={handlers}
        lookups={moveLookups(MOVE_REQUEST)}
        now={AT}
      />,
    );

    expect(
      screen.getByText(m.dm_extras_move_request_title({ count: 3, circle: "🚀 Launch" })),
    ).toBeTruthy();
    expect(screen.getByText(m.dm_extras_move_request_needs_you())).toBeTruthy();
    expect(screen.getByText("Lisbon?")).toBeTruthy();

    fireEvent.press(screen.getByText(m.dm_extras_move_approve()));
    fireEvent.press(screen.getByText(m.dm_extras_move_decline()));

    expect(handlers.onAnswerMove).toHaveBeenNthCalledWith(1, moveEvent, true);
    expect(handlers.onAnswerMove).toHaveBeenNthCalledWith(2, moveEvent, false);
  });

  it("waits on the partner when the viewer asked", () => {
    const request = { ...MOVE_REQUEST, partnerMemberId: memberIdOf("kai") };
    const screen = render(
      <ChatSystemRow
        row={system({ ...moveEvent, counterpart: author(KAI) }, THEO)}
        flash={null}
        callbacks={callbacks()}
        lookups={moveLookups(request)}
      />,
    );

    expect(screen.getByText(m.dm_extras_move_request_waiting({ name: "Kai" }))).toBeTruthy();
    expect(screen.queryByTestId("chatMoveApprove")).toBeNull();
  });

  it("links to the conversation the messages moved to", () => {
    const handlers = callbacks();
    const event: Extract<ChatSystemEvent, { kind: "moveLink" }> = {
      kind: "moveLink",
      moveRequestId: "move-1",
      teamId: "team-1",
      postId: "post-1",
      messageCount: 3,
    };
    const screen = render(
      <ChatSystemRow
        row={system(event)}
        flash={null}
        callbacks={handlers}
        lookups={moveLookups({ ...MOVE_REQUEST, status: "approved" })}
      />,
    );

    fireEvent.press(screen.getByTestId("chatMoveLinkOpen"));

    expect(handlers.onOpenMovedConversation).toHaveBeenCalledWith(event, "launch");
  });
});
