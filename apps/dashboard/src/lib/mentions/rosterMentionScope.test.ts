import type { MentionAdapter, MentionSuggestionItem } from "@reintersect/tiptap-svelte";
import { ConnectPeerNotFoundError } from "@reintersect/effect/errors";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rosterMentionAdapter } from "./rosterMentionScope.svelte";

const mocks = vi.hoisted(() => ({
  ensureRosterActor: vi.fn(),
  capture: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  queries: {
    connect: {
      forCircle: (args: unknown) => ({ name: "forCircle", args }),
      roster: (args: unknown) => ({ name: "roster", args }),
    },
  },
}));
vi.mock("@reintersect/tiptap-svelte", () => ({
  setMentionAdapter: vi.fn(),
  useOptionalMentionAdapter: vi.fn(),
}));
vi.mock("$lib/components/zero", () => ({ useZero: vi.fn() }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("svelte-sonner", () => ({ toast: { error: mocks.toastError } }));
vi.mock("$lib/components/connect/connectRpc", async () => {
  const { Context, Layer } = await import("effect");

  class ConnectRPCClient extends Context.Tag("test/ConnectRPCClient")<
    ConnectRPCClient,
    {
      readonly EnsureRosterActor: (
        payload: unknown,
      ) => Effect.Effect<{ actorId: string }, ConnectPeerNotFoundError>;
    }
  >() {
    static readonly Default = Layer.succeed(ConnectRPCClient, {
      EnsureRosterActor: (payload: unknown) => mocks.ensureRosterActor(payload),
    });
  }

  return { ConnectRPCClient };
});

interface FakeQuery {
  readonly name: "forCircle" | "roster";
  readonly args: { readonly teamId: string; readonly peerId?: string; readonly search?: string };
}

const chatPeer = (id: string, kind: "slack" | "discord", channel: string) => ({
  id,
  kind,
  status: "active",
  displayName: kind === "discord" ? "Acme" : "Rocicorp",
  chatChannelName: channel,
  rosterCount: 2,
  rosterSyncedAt: Date.UTC(2026, 9, 1),
  rosterFrozenAt: null,
});

const CIRCLES: Record<string, unknown> = {
  "team-discord": {
    status: "active",
    connection: { peers: [chatPeer("peer-discord", "discord", "general")] },
  },
  "team-slack": {
    status: "active",
    connection: { peers: [chatPeer("peer-slack", "slack", "launch")] },
  },
};

const ROSTERS: Record<string, ReadonlyArray<{ externalUserId: string; displayName: string }>> = {
  "peer-discord": [
    { externalUserId: "D1", displayName: "Ada Lovelace" },
    { externalUserId: "D2", displayName: "Adam Smith" },
  ],
  "peer-slack": [{ externalUserId: "S1", displayName: "Ada Byron" }],
};

const rosterRows = (peerId: string, search: string) =>
  (ROSTERS[peerId] ?? [])
    .filter(({ displayName }) => displayName.toLowerCase().includes(search.toLowerCase()))
    .map((row) => ({ ...row, id: `row-${row.externalUserId}`, avatarUrl: null, actorId: null }));

interface FakeRunOptions {
  readonly type: "unknown" | "complete";
  readonly ttl?: string;
}

interface FakeZeroOptions {
  readonly synced?: (query: FakeQuery) => Promise<unknown>;
  readonly local?: (query: FakeQuery) => unknown;
  readonly circlesOnDevice?: boolean;
}

const fakeZero = ({ synced, local, circlesOnDevice = true }: FakeZeroOptions = {}) => {
  const run = vi.fn((query: FakeQuery, options: FakeRunOptions) => {
    if (query.name === "forCircle") {
      const cold = !circlesOnDevice && options.type === "unknown";

      return Promise.resolve(cold ? undefined : CIRCLES[query.args.teamId]);
    }
    if (options.type === "unknown") return Promise.resolve(local?.(query) ?? []);
    if (synced) return synced(query);

    return Promise.resolve(rosterRows(query.args.peerId ?? "", query.args.search ?? ""));
  });
  const preload = vi.fn(() => ({ cleanup: vi.fn(), complete: Promise.resolve() }));

  return { run, preload };
};

const NEVER = () => new Promise<never>(() => undefined);

const MEMBER: MentionSuggestionItem = { id: "member-ada", type: "person", text: "Ada King" };

const parentAdapter = (): MentionAdapter => ({
  search: vi.fn(() => Promise.resolve([MEMBER])),
  resolveItem: vi.fn(() => undefined),
  onSelect: vi.fn(),
});

interface AdapterOptions {
  readonly target: { teamId: string | undefined };
  readonly zero: ReturnType<typeof fakeZero>;
  readonly parent?: MentionAdapter;
}

const adapterFor = ({ target, zero, parent = parentAdapter() }: AdapterOptions) =>
  rosterMentionAdapter({
    parent,
    teamId: () => target.teamId,
    zero: () => zero as never,
  });

const ids = (items: ReadonlyArray<MentionSuggestionItem>) => items.map(({ id }) => id);

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("rosterMentionAdapter", () => {
  it("offers the roster of the circle the composer writes to and swaps it with the target", async () => {
    const target = { teamId: "team-discord" as string | undefined };
    const adapter = adapterFor({ target, zero: fakeZero() });

    const discord = await adapter.search("ada");

    expect(ids(discord)).toEqual([
      "member-ada",
      "roster:discord:peer-discord:D1",
      "roster:discord:peer-discord:D2",
    ]);
    expect(discord[1]).toMatchObject({ text: "Ada Lovelace", subtitle: "#general on Discord" });

    target.teamId = "team-slack";

    const slack = await adapter.search("ada");

    expect(ids(slack)).toEqual(["member-ada", "roster:slack:peer-slack:S1"]);
    expect(slack[1]).toMatchObject({ subtitle: "#launch on Slack" });
  });

  it("offers no roster outside a connect circle or without a target", async () => {
    const zero = fakeZero();
    const target = { teamId: "team-plain" as string | undefined };
    const adapter = adapterFor({ target, zero });

    expect(ids(await adapter.search("ada"))).toEqual(["member-ada"]);

    target.teamId = undefined;

    expect(ids(await adapter.search("ada"))).toEqual(["member-ada"]);
    expect(zero.run.mock.calls.some(([query]) => query.name === "roster")).toBe(false);
  });

  it("drops roster rows when the target circle changes during the search", async () => {
    const target = { teamId: "team-discord" as string | undefined };
    const pending: { release?: () => void } = {};
    const zero = fakeZero({
      synced: (query) =>
        new Promise((resolve) => {
          pending.release = () => resolve(rosterRows(query.args.peerId ?? "", "ada"));
        }),
    });
    const adapter = adapterFor({ target, zero });

    const searching = adapter.search("ada");

    await vi.waitFor(() => expect(pending.release).toBeDefined());
    target.teamId = "team-slack";
    pending.release?.();

    expect(ids(await searching)).toEqual(["member-ada"]);
  });

  it("leaves the roster out of searches limited to other types and keeps results if it fails", async () => {
    const target = { teamId: "team-discord" as string | undefined };
    const zero = fakeZero({ synced: () => Promise.reject(new Error("dropped")) });
    const adapter = adapterFor({ target, zero });

    expect(ids(await adapter.search("ada", { types: ["circle"] }))).toEqual(["member-ada"]);
    expect(zero.run).not.toHaveBeenCalled();
    expect(ids(await adapter.search("ada"))).toEqual(["member-ada"]);
  });

  it("keeps member results waiting only briefly for a slow roster, using rows on this device", async () => {
    vi.useFakeTimers();

    const target = { teamId: "team-discord" as string | undefined };
    const zero = fakeZero({
      synced: NEVER,
      local: (query) => rosterRows(query.args.peerId ?? "", "lovelace"),
    });
    const adapter = adapterFor({ target, zero });

    const searching = adapter.search("ada");

    await vi.advanceTimersByTimeAsync(1000);

    expect(ids(await searching)).toEqual(["member-ada", "roster:discord:peer-discord:D1"]);
    expect(zero.run).toHaveBeenCalledWith(expect.objectContaining({ name: "forCircle" }), {
      type: "unknown",
    });
    expect(zero.run).toHaveBeenCalledWith(expect.objectContaining({ name: "roster" }), {
      type: "complete",
      ttl: "10s",
    });
    expect(zero.run).toHaveBeenCalledWith(
      { name: "roster", args: { teamId: "team-discord", peerId: "peer-discord", limit: 200 } },
      { type: "unknown" },
    );
    expect(zero.preload).toHaveBeenCalledWith(
      { name: "roster", args: { teamId: "team-discord", peerId: "peer-discord", limit: 200 } },
      { ttl: "5m" },
    );
  });

  it("asks the server for the circle's connection when this device hasn't loaded it yet", async () => {
    const target = { teamId: "team-discord" as string | undefined };
    const zero = fakeZero({ circlesOnDevice: false });
    const adapter = adapterFor({ target, zero });

    expect(ids(await adapter.search("ada"))).toContain("roster:discord:peer-discord:D1");
    expect(zero.run).toHaveBeenCalledWith(expect.objectContaining({ name: "forCircle" }), {
      type: "complete",
      ttl: "10s",
    });
  });

  it("stops at a search the suggestion list has aborted", async () => {
    const target = { teamId: "team-discord" as string | undefined };
    const zero = fakeZero({
      synced: NEVER,
      local: (query) => rosterRows(query.args.peerId ?? "", ""),
    });
    const adapter = adapterFor({ target, zero });
    const aborted = new AbortController();

    aborted.abort();

    expect(ids(await adapter.search("ada", { signal: aborted.signal }))).toEqual(["member-ada"]);
    expect(zero.run).not.toHaveBeenCalled();

    const inFlight = new AbortController();
    const searching = adapter.search("ada", { signal: inFlight.signal });

    await vi.waitFor(() =>
      expect(zero.run).toHaveBeenCalledWith(expect.objectContaining({ name: "roster" }), {
        type: "complete",
        ttl: "10s",
      }),
    );
    inFlight.abort();

    expect(ids(await searching)).toEqual(["member-ada"]);
  });

  it("links a picked roster person to an actor and records the pick", async () => {
    const target = { teamId: "team-discord" as string | undefined };
    const parent = parentAdapter();
    const zero = fakeZero();
    const adapter = adapterFor({ target, zero, parent });
    const [, ada] = await adapter.search("ada");

    zero.run.mockClear();
    mocks.ensureRosterActor.mockReturnValue(Effect.succeed({ actorId: "actor-ada" }));

    expect(ada && (await adapter.resolveItem?.(ada))).toMatchObject({
      id: "actor-ada",
      type: "person",
      text: "Ada Lovelace",
    });
    expect(mocks.ensureRosterActor).toHaveBeenCalledWith({
      peerId: "peer-discord",
      externalUserId: "D1",
    });
    expect(mocks.capture).toHaveBeenCalledWith("connect_roster_mention_picked", {
      provider: "discord",
      target_peer_id: "peer-discord",
    });
    expect(zero.run).not.toHaveBeenCalled();

    adapter.resolveItem?.(MEMBER);

    expect(parent.resolveItem).toHaveBeenCalledWith(MEMBER);
  });

  it("shows a toast and inserts nothing when the pick fails", async () => {
    const target = { teamId: "team-discord" as string | undefined };
    const adapter = adapterFor({ target, zero: fakeZero() });
    const [, ada] = await adapter.search("ada");

    mocks.ensureRosterActor.mockReturnValue(Effect.fail(new ConnectPeerNotFoundError()));

    expect(ada && (await adapter.resolveItem?.(ada))).toBeUndefined();
    expect(mocks.toastError).toHaveBeenCalledOnce();
    expect(mocks.capture).not.toHaveBeenCalled();
  });

  it("keeps roster picks out of the parent's search history", async () => {
    const target = { teamId: "team-discord" as string | undefined };
    const parent = parentAdapter();
    const adapter = adapterFor({ target, zero: fakeZero(), parent });
    const [, ada] = await adapter.search("ada");

    if (ada) adapter.onSelect?.(ada, "ada");
    adapter.onSelect?.(MEMBER, "ada");

    expect(parent.onSelect).toHaveBeenCalledOnce();
    expect(parent.onSelect).toHaveBeenCalledWith(MEMBER, "ada");
  });
});
