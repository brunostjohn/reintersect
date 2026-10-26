import type { MentionAdapter, MentionSuggestionItem } from "@reintersect/tiptap-svelte";
import { ConnectPeerNotFoundError } from "@reintersect/effect/errors";
import { Effect } from "effect";
import { afterEach, assert, describe, expect, it, vi } from "vitest";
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
      mentionRoster: (args: unknown) => ({ name: "mentionRoster", args }),
      userGroups: (args: unknown) => ({ name: "userGroups", args }),
      reintersectRoster: (args: unknown) => ({ name: "reintersectRoster", args }),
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
      ) => Effect.Effect<
        { actorId: string; kind: "person" | "app" | "group" },
        ConnectPeerNotFoundError
      >;
    }
  >() {
    static readonly Default = Layer.succeed(ConnectRPCClient, {
      EnsureRosterActor: (payload: unknown) => mocks.ensureRosterActor(payload),
    });
  }

  return { ConnectRPCClient };
});

interface FakeQuery {
  readonly name: "forCircle" | "mentionRoster" | "userGroups" | "reintersectRoster";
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

CIRCLES["team-mixed"] = {
  status: "active",
  connection: {
    peers: [
      chatPeer("peer-discord", "discord", "general"),
      chatPeer("peer-slack", "slack", "launch"),
      {
        id: "peer-rei",
        kind: "reintersect",
        teamId: "team-partner",
        status: "active",
        displayName: "Partner",
      },
      {
        id: "peer-own",
        kind: "reintersect",
        teamId: "team-mixed",
        status: "active",
        displayName: "Home",
      },
      {
        id: "peer-ended",
        kind: "reintersect",
        teamId: "team-ended",
        status: "disconnected",
        displayName: "Ended",
      },
    ],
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
    .map((row) => ({
      ...row,
      id: `row-${row.externalUserId}`,
      avatarUrl: null,
      actorId: null,
      isBot: false,
    }));

const USER_GROUPS: Record<string, ReadonlyArray<{ externalGroupId: string; handle: string }>> = {
  "peer-slack": [{ externalGroupId: "S0ONCALL", handle: "rocicorp-oncall" }],
};

const userGroupRows = (peerId: string, search: string) =>
  (USER_GROUPS[peerId] ?? [])
    .filter(({ handle }) => handle.includes(search.toLowerCase()))
    .map((group) => ({ ...group, displayName: "Rocicorp on-call", actorId: null }));

const userGroupsFor = ({ args: { peerId = "", search = "" } }: FakeQuery) =>
  Promise.resolve(userGroupRows(peerId, search));

interface FakeRunOptions {
  readonly type: "unknown" | "complete";
  readonly ttl?: string;
}

interface FakeZeroOptions {
  readonly synced?: (query: FakeQuery) => Promise<unknown>;
  readonly reiSynced?: () => Promise<unknown>;
  readonly local?: (query: FakeQuery) => unknown;
  readonly circlesOnDevice?: boolean;
}

const fakeZero = ({ synced, reiSynced, local, circlesOnDevice = true }: FakeZeroOptions = {}) => {
  const runRoster = (query: FakeQuery, options: FakeRunOptions) => {
    if (query.name === "forCircle") {
      const cold = !circlesOnDevice && options.type === "unknown";

      return Promise.resolve(cold ? undefined : CIRCLES[query.args.teamId]);
    }
    if (query.name === "reintersectRoster") {
      return (
        reiSynced?.() ??
        Promise.resolve([{ id: "member-partner", displayName: "Ada Partner", avatarUrl: null }])
      );
    }
    if (options.type === "unknown") return Promise.resolve(local?.(query) ?? []);
    return (
      synced?.(query) ??
      Promise.resolve(rosterRows(query.args.peerId ?? "", query.args.search ?? ""))
    );
  };
  const run = vi.fn((query: FakeQuery, options: FakeRunOptions) =>
    query.name === "userGroups" ? userGroupsFor(query) : runRoster(query, options),
  );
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
    expect(zero.run.mock.calls.some(([query]) => query.name === "mentionRoster")).toBe(false);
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

  it("publishes cached roster matches then includes additional server matches", async () => {
    vi.useFakeTimers();

    const pending = Promise.withResolvers<unknown>();
    const onResults = vi.fn();
    const target = { teamId: "team-discord" as string | undefined };
    const zero = fakeZero({
      synced: () => pending.promise,
      local: (query) => rosterRows(query.args.peerId ?? "", "lovelace"),
    });
    const adapter = adapterFor({ target, zero });

    const searching = adapter.search("ada", { onResults });

    await vi.advanceTimersByTimeAsync(1000);

    expect(ids(onResults.mock.lastCall?.[0] ?? [])).toEqual([
      "member-ada",
      "roster:discord:peer-discord:D1",
    ]);
    pending.resolve(rosterRows("peer-discord", "ada"));
    expect(ids(await searching)).toEqual([
      "member-ada",
      "roster:discord:peer-discord:D1",
      "roster:discord:peer-discord:D2",
    ]);
    expect(zero.run).toHaveBeenCalledWith(expect.objectContaining({ name: "forCircle" }), {
      type: "unknown",
    });
    expect(zero.run).toHaveBeenCalledWith(expect.objectContaining({ name: "mentionRoster" }), {
      type: "complete",
      ttl: "10s",
    });
    expect(zero.run).toHaveBeenCalledWith(
      {
        name: "mentionRoster",
        args: { teamId: "team-discord", peerId: "peer-discord", limit: 200 },
      },
      { type: "unknown" },
    );
    expect(zero.preload).toHaveBeenCalledWith(
      {
        name: "mentionRoster",
        args: { teamId: "team-discord", peerId: "peer-discord", limit: 200 },
      },
      { ttl: "5m" },
    );
  });

  it("waits for a cold roster instead of discarding people after the grace period", async () => {
    vi.useFakeTimers();

    const pending = Promise.withResolvers<unknown>();
    const adapter = adapterFor({
      target: { teamId: "team-discord" },
      zero: fakeZero({ synced: () => pending.promise }),
    });
    const settled = vi.fn();
    const searching = adapter.search("ada").then((items) => {
      settled();
      return items;
    });

    await vi.advanceTimersByTimeAsync(1000);

    expect(settled).not.toHaveBeenCalled();
    pending.resolve(rosterRows("peer-discord", "ada"));
    expect(ids(await searching)).toContain("roster:discord:peer-discord:D1");
  });

  it("publishes normal and ready peer results while another peer is pending", async () => {
    vi.useFakeTimers();

    const pending = Promise.withResolvers<unknown>();
    const onResults = vi.fn();
    const adapter = adapterFor({
      target: { teamId: "team-mixed" },
      zero: fakeZero({ reiSynced: () => pending.promise }),
    });
    const searching = adapter.search("ada", { onResults });

    await vi.advanceTimersByTimeAsync(200);

    expect(ids(onResults.mock.calls[0][0])).toEqual(["member-ada"]);
    expect(ids(onResults.mock.lastCall?.[0] ?? [])).toEqual([
      "member-ada",
      "roster:discord:peer-discord:D1",
      "roster:discord:peer-discord:D2",
      "roster:slack:peer-slack:S1",
    ]);

    pending.resolve([{ id: "member-partner", displayName: "Ada Partner" }]);
    const results = await searching;

    expect(ids(results)).toContain("roster:reintersect:peer-rei:member-partner");
    expect(onResults).toHaveBeenLastCalledWith(results);
  });

  it.each(["discord", "reintersect"])(
    "settles a cancelled cold %s search after the grace period",
    async (provider) => {
      vi.useFakeTimers();

      const pending = Promise.withResolvers<unknown>();
      const controller = new AbortController();
      const onResults = vi.fn();
      const adapter = adapterFor({
        target: { teamId: provider === "discord" ? "team-discord" : "team-mixed" },
        zero: fakeZero({ synced: () => pending.promise, reiSynced: () => pending.promise }),
      });
      const searching = adapter.search("ada", { signal: controller.signal, onResults });

      await vi.advanceTimersByTimeAsync(200);
      expect(onResults).toHaveBeenCalledWith([MEMBER]);
      controller.abort();

      expect(await searching).toEqual([MEMBER]);
      onResults.mockClear();
      pending.resolve([]);
      await vi.advanceTimersByTimeAsync(200);

      expect(onResults).not.toHaveBeenCalled();
    },
  );

  it("offers people from every live connected peer without querying its own or ended REI peer", async () => {
    const zero = fakeZero();
    const adapter = adapterFor({ target: { teamId: "team-mixed" }, zero });

    expect(ids(await adapter.search("ada"))).toEqual([
      "member-ada",
      "roster:discord:peer-discord:D1",
      "roster:discord:peer-discord:D2",
      "roster:slack:peer-slack:S1",
      "roster:reintersect:peer-rei:member-partner",
    ]);
    expect(zero.run.mock.calls.filter(([query]) => query.name === "reintersectRoster")).toEqual([
      [
        {
          name: "reintersectRoster",
          args: { teamId: "team-mixed", peerId: "peer-rei", search: "ada", limit: 20 },
        },
        { type: "complete", ttl: "10s" },
      ],
    ]);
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
      expect(zero.run).toHaveBeenCalledWith(expect.objectContaining({ name: "mentionRoster" }), {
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
    mocks.ensureRosterActor.mockReturnValue(
      Effect.succeed({ actorId: "actor-ada", kind: "person" }),
    );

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
      target_kind: "person",
    });
    expect(zero.run).not.toHaveBeenCalled();

    adapter.resolveItem?.(MEMBER);

    expect(parent.resolveItem).toHaveBeenCalledWith(MEMBER);
  });

  it("resolves a REI roster pick to its external actor and records the provider", async () => {
    mocks.ensureRosterActor.mockReturnValue(
      Effect.succeed({ actorId: "external-partner", kind: "person" }),
    );
    const adapter = adapterFor({ target: { teamId: "team-mixed" }, zero: fakeZero() });
    const items = await adapter.search("ada");
    const item = items.find(({ id }) => id === "roster:reintersect:peer-rei:member-partner");

    assert(item);
    expect(await adapter.resolveItem?.(item)).toMatchObject({
      id: "external-partner",
      text: "Ada Partner",
    });
    expect(mocks.ensureRosterActor).toHaveBeenCalledWith({
      peerId: "peer-rei",
      externalUserId: "member-partner",
    });
    expect(mocks.capture).toHaveBeenCalledWith("connect_roster_mention_picked", {
      provider: "reintersect",
      target_peer_id: "peer-rei",
      target_kind: "person",
    });
  });

  it("offers a Slack user group and records a group pick", async () => {
    mocks.ensureRosterActor.mockReturnValue(
      Effect.succeed({ actorId: "actor-oncall", kind: "group" }),
    );
    const adapter = adapterFor({ target: { teamId: "team-slack" }, zero: fakeZero() });
    const items = await adapter.search("oncall");
    const oncall = items.find(({ id }) => id === "roster:slack:peer-slack:S0ONCALL");

    assert(oncall);
    expect(oncall).toMatchObject({
      text: "rocicorp-oncall",
      subtitle: "Rocicorp on-call · User group on Slack",
    });
    expect(await adapter.resolveItem?.(oncall)).toMatchObject({ id: "actor-oncall" });
    expect(mocks.ensureRosterActor).toHaveBeenCalledWith({
      peerId: "peer-slack",
      externalUserId: "S0ONCALL",
    });
    expect(mocks.capture).toHaveBeenCalledWith("connect_roster_mention_picked", {
      provider: "slack",
      target_peer_id: "peer-slack",
      target_kind: "group",
    });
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
