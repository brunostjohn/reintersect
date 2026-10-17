/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { HomeCircleRowProps } from "./HomeCircleRow";
import { render } from "@testing-library/react-native";
import { readStateOf } from "@/components/circlesAll/circleStateFixtures";
import { HomeCircleRow } from "./HomeCircleRow";

interface AmbientOptions {
  readonly team: unknown;
  readonly lastSeenActivityId: string | null;
}

const mockAmbient = jest.fn((_options: AmbientOptions) => false);
const mockChat = { enabled: true };

jest.mock("@/hooks/useCircleAmbientActivity", () => ({
  useCircleAmbientActivity: (options: AmbientOptions) => mockAmbient(options),
}));
jest.mock("@reintersect/zero/helpers", () =>
  jest.requireActual("@/components/chat/model/jestMocks").zeroHelpersMock(),
);
jest.mock("@/hooks/useCircleChatFlag", () => ({
  useCircleChatEnabled: () => mockChat.enabled,
}));
jest.mock("@/components/circlesAll/useCircleRowMenuSections", () => ({
  useCircleRowMenuSections: () => [],
}));
jest.mock("@/components/home/favouritePinItems", () => ({
  circlePinItem: () => null,
  withPinSection: () => [],
}));
jest.mock("@/components/home/HomeCircleRowView", () => ({ HomeCircleRowView: () => null }));

const ACTIVITY = { id: "01JA0000000000000000000005" };

const props = (kind: "chat" | "posts") =>
  ({
    team: { id: "team-1", slug: "launch", kind, messageBoardActivity: ACTIVITY },
    membership: readStateOf({ lastSeenActivityId: "01JA0000000000000000000001" }),
    unreadCount: 0,
    favourites: { ready: true },
    placement: "circles",
    pins: {},
    streams: [],
    onCustomMute: jest.fn(),
  }) as unknown as HomeCircleRowProps;

const ambientTeam = () => mockAmbient.mock.calls.at(-1)?.[0]?.team;

describe("HomeCircleRow ambient activity", () => {
  beforeEach(() => {
    mockAmbient.mockClear();
    mockChat.enabled = true;
  });

  it("never reads message board activity for a chat circle", () => {
    render(<HomeCircleRow {...props("chat")} />);

    expect(ambientTeam()).toEqual({ id: "team-1", messageBoardActivity: undefined });
  });

  it("reads message board activity for a posts circle, from the member's read state", () => {
    render(<HomeCircleRow {...props("posts")} />);

    expect(ambientTeam()).toMatchObject({ id: "team-1", messageBoardActivity: ACTIVITY });
    expect(mockAmbient.mock.calls.at(-1)?.[0]?.lastSeenActivityId).toBe(
      "01JA0000000000000000000001",
    );
  });

  it("reads message board activity for a chat circle while circle chat is off", () => {
    mockChat.enabled = false;
    render(<HomeCircleRow {...props("chat")} />);

    expect(ambientTeam()).toMatchObject({ id: "team-1", messageBoardActivity: ACTIVITY });
  });
});
