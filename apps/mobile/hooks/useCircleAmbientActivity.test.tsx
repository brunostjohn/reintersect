/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides these globals in the native test runtime.

import { renderHook } from "@testing-library/react-native";
import { useCircleAmbientActivity } from "./useCircleAmbientActivity";

interface ActivityRow {
  activity?: { id: string; teamId: string };
  subscribers?: { notificationPreference: string; lastSeenActivityId: string | null };
}

const mockState: {
  rows: ActivityRow[] | undefined;
  type: "complete" | "unknown";
  requested: unknown[];
} = { rows: [], type: "complete", requested: [] };

jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: (query: unknown) => {
    mockState.requested.push(query);
    return query ? [mockState.rows, { type: mockState.type }] : [undefined, { type: "unknown" }];
  },
}));
jest.mock("@reintersect/zero", () => ({
  queries: { circles: { unseenActivityByPost: (args: unknown) => args } },
}));

const TEAM = { id: "team-1", messageBoardActivity: { id: "05" } };

const unseen = (id: string, subscribers?: ActivityRow["subscribers"]): ActivityRow => ({
  activity: { id, teamId: TEAM.id },
  subscribers,
});

const render = (lastSeenActivityId: string | null, team = TEAM) =>
  renderHook(() =>
    useCircleAmbientActivity({
      lastSeenActivityId,
      team: team as Parameters<typeof useCircleAmbientActivity>[0]["team"],
    }),
  ).result.current;

describe("useCircleAmbientActivity", () => {
  beforeEach(() => {
    mockState.rows = [];
    mockState.type = "complete";
    mockState.requested = [];
  });

  it("skips the query when the circle has nothing newer than its watermark", () => {
    mockState.rows = [unseen("05")];
    expect(render("05")).toBe(false);
    expect(render(null, { ...TEAM, messageBoardActivity: undefined } as never)).toBe(false);
    expect(mockState.requested.every((query) => query === false)).toBe(true);
  });

  it("asks for activity after the circle watermark", () => {
    render("03");
    expect(mockState.requested.at(-1)).toEqual({ afterActivityId: "03", teamId: TEAM.id });
    render(null);
    expect(mockState.requested.at(-1)).toEqual({ afterActivityId: undefined, teamId: TEAM.id });
  });

  it("shows activity on a post the viewer has not read", () => {
    mockState.rows = [unseen("05", { notificationPreference: "all", lastSeenActivityId: "02" })];
    expect(render("03")).toBe(true);
    mockState.rows = [unseen("05")];
    expect(render(null)).toBe(true);
  });

  it("ignores posts the viewer already read", () => {
    mockState.rows = [unseen("05", { notificationPreference: "all", lastSeenActivityId: "05" })];
    expect(render("03")).toBe(false);
  });

  it("ignores muted posts", () => {
    mockState.rows = [unseen("05", { notificationPreference: "muted", lastSeenActivityId: null })];
    expect(render("03")).toBe(false);
  });

  it("ignores activity at or before the circle watermark and from other circles", () => {
    mockState.rows = [unseen("03"), { activity: { id: "05", teamId: "team-2" } }, {}];
    expect(render("03")).toBe(false);
  });

  it("waits for a complete result", () => {
    mockState.rows = [unseen("05")];
    mockState.type = "unknown";
    expect(render("03")).toBe(false);
  });
});
