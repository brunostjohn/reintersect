/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { CallSource } from "@/components/chat/model/rowSources";
import { m } from "@reintersect/copy/messages";
import { fireEvent, render } from "@testing-library/react-native";
import { type FixturePerson, memberIdOf, memberRow } from "@/components/chat/model/chatRowFixtures";
import { streamRow } from "@/components/chat/model/rows";
import { ChatCallRow } from "./ChatCallRow";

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
jest.mock("react-native-reanimated", () => jest.requireActual("./rowsJestMocks").reanimatedMock());
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/lib/apolloCdn", () =>
  jest.requireActual("@/components/chat/model/jestMocks").apolloCdnMock(),
);

const KAI: FixturePerson = { id: "kai", name: "Kai Brennan", kind: "member" };
const CONTEXT = { viewerId: memberIdOf("theo"), teamSlug: "launch" };
const AT = Date.parse("2026-10-05T09:00:00.000Z");

const callRow = (overrides: Partial<CallSource> = {}) => {
  const row = streamRow(
    {
      id: "entry-call",
      kind: "call",
      createdAt: AT,
      call: {
        id: "call-1",
        postId: "post-call",
        title: "Pricing sync",
        status: "ended",
        scheduledFor: null,
        startedAt: AT,
        durationSeconds: 600,
        endReason: "roomFinished",
        liveHeadline: null,
        summary: { headline: "Pricing lands at 15 a seat" },
        createdById: memberIdOf("kai"),
        createdBy: memberRow(KAI),
        participants: [{}, {}],
        ...overrides,
      },
    },
    CONTEXT,
  );

  if (row?.kind !== "call") throw new Error("Expected a call row");

  return row;
};

const callbacks = () => ({ onJoinCall: jest.fn(), onOpenSummary: jest.fn() });

describe("ChatCallRow", () => {
  it("shows an ended call with its length, people, headline and summary", () => {
    const handlers = callbacks();
    const row = callRow();
    const screen = render(<ChatCallRow row={row} flash={null} callbacks={handlers} />);

    expect(screen.getByText("Pricing sync")).toBeTruthy();
    expect(screen.getByText(m.circle_chat_stream_call_ended({ count: 10 }))).toBeTruthy();
    expect(screen.getByText(m.circle_chat_stream_call_people({ count: 2 }))).toBeTruthy();
    expect(screen.getByText("Pricing lands at 15 a seat")).toBeTruthy();
    expect(screen.queryByTestId("chatCallLiveDot")).toBeNull();

    fireEvent.press(screen.getByText(m.circle_chat_stream_call_summary()));

    expect(handlers.onOpenSummary).toHaveBeenCalledWith(row.call);
  });

  it("offers Join on a live call", () => {
    const handlers = callbacks();
    const row = callRow({ status: "live", durationSeconds: null, liveHeadline: "Seat pricing" });
    const screen = render(<ChatCallRow row={row} flash={null} callbacks={handlers} />);

    expect(screen.getByText(m.circle_chat_stream_call_live())).toBeTruthy();
    expect(screen.getByTestId("chatCallLiveDot")).toBeTruthy();

    fireEvent.press(screen.getByText(m.circle_chat_stream_call_join()));

    expect(handlers.onJoinCall).toHaveBeenCalledWith(row.call);
  });

  it("says nobody joined a call that never started, with no action", () => {
    const row = callRow({ status: "cancelled", endReason: "neverJoined", participants: [] });
    const screen = render(<ChatCallRow row={row} flash={null} callbacks={callbacks()} />);

    expect(screen.getByText(m.circle_chat_stream_call_nobody_joined())).toBeTruthy();
    expect(screen.queryByTestId("chatCallJoin")).toBeNull();
    expect(screen.queryByTestId("chatCallSummary")).toBeNull();
  });
});
