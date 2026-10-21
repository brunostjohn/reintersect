/// <reference types="jest" />
import type { TranscriptToolItemPreview } from "@reintersect/database/agentTranscript";
import type { TurnSegment } from "@/lib/agents/types";
import { renderHook } from "@testing-library/react-native";
import { useChainItems } from "./useChainItems";

const mockQuery = jest.fn();

jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: (...args: unknown[]) => mockQuery(...args),
}));
jest.mock("@reintersect/zero", () => ({
  queries: { ai: { chainItems: (args: unknown) => args } },
}));

const preview = (status: string): TranscriptToolItemPreview => ({
  type: "tool-ExecuteConnectorTools",
  toolCallId: "call-1",
  state: "output-available",
  preliminary: true,
  output: { data: { results: [{ index: 0, status }] } },
  hasDetail: true,
});

const segment: TurnSegment = {
  key: "message:0",
  id: "message:0",
  anchor: 0,
  kind: "chain",
  complete: false,
  part: null,
  persisted: true,
  itemCount: 1,
  items: [],
};

beforeEach(() => {
  mockQuery.mockReset();
  mockQuery.mockReturnValue([[], { type: "unknown" }]);
});

it.each(["approval-requested", "input-requested", "connection-required"])(
  "loads a collapsed active chain and reveals %s after remount",
  (status) => {
    const options = {
      conversationId: "conversation",
      segment,
      active: true,
      wantOpen: false,
      chainKey: `pending-${status}`,
    };
    const screen = renderHook(() => useChainItems(options));

    expect(mockQuery).toHaveBeenLastCalledWith(
      { conversationId: "conversation", segmentId: segment.id },
      { ttl: "5m" },
    );
    expect(screen.result.current.open).toBe(false);
    mockQuery.mockReturnValue([
      [{ id: "item", partIndex: 0, preview: preview(status) }],
      { type: "complete" },
    ]);
    screen.rerender({});
    expect(screen.result.current.open).toBe(true);
    screen.unmount();

    const remounted = renderHook(() => useChainItems(options));

    expect(remounted.result.current.open).toBe(true);
    mockQuery.mockReturnValue([
      [{ id: "item", partIndex: 0, preview: preview("succeeded") }],
      { type: "complete" },
    ]);
    remounted.rerender({});
    expect(remounted.result.current.open).toBe(false);
  },
);

it("keeps ordinary live work collapsed and respects manual expansion", () => {
  mockQuery.mockReturnValue([
    [{ id: "item", partIndex: 0, preview: preview("running") }],
    { type: "complete" },
  ]);
  const screen = renderHook(
    ({ wantOpen }: { wantOpen: boolean }) =>
      useChainItems({
        conversationId: "conversation",
        segment,
        active: true,
        wantOpen,
        chainKey: "ordinary",
      }),
    { initialProps: { wantOpen: false } },
  );

  expect(screen.result.current.open).toBe(false);
  screen.rerender({ wantOpen: true });
  expect(screen.result.current.open).toBe(true);
});

it("does not load a collapsed historical chain", () => {
  const screen = renderHook(() =>
    useChainItems({
      conversationId: "conversation",
      segment,
      active: false,
      wantOpen: false,
      chainKey: "historical",
    }),
  );

  expect(mockQuery).toHaveBeenLastCalledWith(undefined, { ttl: "5m" });
  expect(screen.result.current.open).toBe(false);
});

it("reveals a live request and collapses it when the turn stops", () => {
  const part = preview("approval-requested");
  const local: TurnSegment = {
    ...segment,
    persisted: false,
    items: [{ key: "live", partIndex: 0, part, preview: part, local: true }],
  };
  const screen = renderHook(
    ({ active }: { active: boolean }) =>
      useChainItems({
        conversationId: "conversation",
        segment: local,
        active,
        wantOpen: false,
        chainKey: "live-request",
      }),
    { initialProps: { active: true } },
  );

  expect(screen.result.current.open).toBe(true);
  screen.rerender({ active: false });
  expect(screen.result.current.open).toBe(false);
});
