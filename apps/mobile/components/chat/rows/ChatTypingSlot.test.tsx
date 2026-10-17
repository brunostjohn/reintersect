/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { render } from "@testing-library/react-native";
import { ChatTypingSlot } from "./ChatTypingSlot";

const mockTypers: { current: ReadonlyArray<string> } = { current: [] };

jest.mock("@reintersect/effect/schema", () => ({
  CIRCLE_AGENT_ACTOR_ID: "reintersect",
  TYPING_TTL: jest.requireActual("effect").Duration.seconds(10),
}));
jest.mock("@/hooks/useRealtimeActivity", () => ({ useTypingWatch: () => mockTypers.current }));
jest.mock("./ChatTypers", () => ({
  ChatTypers: ({ typers }: { typers: ReadonlyArray<string> }) => {
    const { Text } = require("react-native");
    return typers.length === 0 ? null : <Text testID="typers">{typers.join(", ")}</Text>;
  },
}));

const SCOPE = { kind: "circle" as const, teamId: "team-1" };

beforeEach(() => {
  mockTypers.current = [];
});

describe("ChatTypingSlot", () => {
  it("keeps its 40pt slot when nobody types", () => {
    const screen = render(<ChatTypingSlot scope={SCOPE} />);

    expect(screen.getByTestId("chatTypingSlot").props.style).toStrictEqual({ height: 40 });
    expect(screen.queryByTestId("typers")).toBeNull();
  });

  it("shows typers inside the slot", () => {
    mockTypers.current = ["member-kai"];

    const screen = render(<ChatTypingSlot scope={SCOPE} />);

    expect(screen.getByTestId("typers").props.children).toBe("member-kai");
  });

  it("hides the agent once its message lands and keeps people typing", () => {
    mockTypers.current = ["reintersect"];

    const screen = render(<ChatTypingSlot scope={SCOPE} latestAgentMessageId="message-1" />);

    expect(screen.getByTestId("typers").props.children).toBe("reintersect");

    screen.rerender(<ChatTypingSlot scope={SCOPE} latestAgentMessageId="message-2" />);

    expect(screen.queryByTestId("typers")).toBeNull();

    mockTypers.current = ["reintersect", "member-kai"];
    screen.rerender(<ChatTypingSlot scope={SCOPE} latestAgentMessageId="message-2" />);

    expect(screen.getByTestId("typers").props.children).toBe("member-kai");
  });

  it("renders nothing inside the slot while hidden", () => {
    mockTypers.current = ["member-kai"];

    const screen = render(<ChatTypingSlot scope={SCOPE} shown={false} />);

    expect(screen.queryByTestId("typers")).toBeNull();
  });
});
