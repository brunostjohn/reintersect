import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAppStreamUnseen } from "./useAppStreamUnseen.svelte";

interface UnseenArgs {
  readonly appStreamId: string;
  readonly after: number;
  readonly limit: number;
}

const mocks = vi.hoisted(() => ({
  rows: [] as Array<{ appStreamId: string; lastAppActivityAt: number }>,
}));

vi.mock("@reintersect/zero", () => ({
  queries: { appStreams: { unseenConversations: (args: UnseenArgs) => args } },
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (getQuery: () => UnseenArgs | undefined) => ({
    get current() {
      const args = getQuery();
      if (args === undefined) return [];

      return mocks.rows
        .filter((row) => row.appStreamId === args.appStreamId && row.lastAppActivityAt > args.after)
        .slice(0, args.limit);
    },
    get complete() {
      return getQuery() !== undefined;
    },
  }),
}));

const JOINED_AT = 1000;

const stream = (id: string, extra = {}) => ({
  id,
  createdAt: 0,
  revokedAt: null,
  subscriptions: undefined,
  ...extra,
});

const state = $state({
  teamId: "team-1" as string | null,
  streams: [stream("ci"), stream("incidents")],
  myMembershipCreatedAt: JOINED_AT as number | null,
  selectedStreamId: null as string | null,
});

const roots: Array<() => void> = [];

const mount = () => {
  const holder = { unseen: undefined as ReturnType<typeof useAppStreamUnseen> | undefined };
  roots.push(
    $effect.root(() => {
      holder.unseen = useAppStreamUnseen(() => state);
    }),
  );
  flushSync();

  return holder.unseen as ReturnType<typeof useAppStreamUnseen>;
};

afterEach(() => {
  for (const cleanup of roots.splice(0)) cleanup();
  mocks.rows = [];
  state.streams = [stream("ci"), stream("incidents")];
  state.selectedStreamId = null;
});

describe("useAppStreamUnseen", () => {
  it("counts each stream on its own so a noisy stream cannot starve another", () => {
    mocks.rows = [
      ...Array.from({ length: 150 }, (_, index) => ({
        appStreamId: "ci",
        lastAppActivityAt: 5000 + index,
      })),
      { appStreamId: "incidents", lastAppActivityAt: 2000 },
    ];
    const unseen = mount();

    expect(unseen.countFor("ci")).toBe(100);
    expect(unseen.countFor("incidents")).toBe(1);
    expect(unseen.total).toBe(101);
    expect(unseen.complete).toBe(true);
  });

  it("skips unsubscribed streams unless selected", () => {
    state.streams = [stream("ci", { subscriptions: { subscribed: false, lastSeenAt: 0 } })];
    mocks.rows = [{ appStreamId: "ci", lastAppActivityAt: 5000 }];
    const unseen = mount();

    expect(unseen.countFor("ci")).toBe(0);

    state.selectedStreamId = "ci";
    flushSync();

    expect(unseen.countFor("ci")).toBe(1);
  });

  it("is incomplete until membership is known", () => {
    state.myMembershipCreatedAt = null;
    const unseen = mount();

    expect(unseen.complete).toBe(false);
    expect(unseen.total).toBe(0);
    state.myMembershipCreatedAt = JOINED_AT;
  });
});
