import type { ReintersectRosterPageRow } from "@reintersect/zero";
import { m } from "@reintersect/copy/messages";
import { cleanup, render, screen, within } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ReintersectRosterSidebar from "./ReintersectRosterSidebar.svelte";
import {
  storyReintersectActors,
  storyReintersectConnection,
  storyReintersectPeer,
} from "./reintersectRosterStoryFixtures";
import { storyChatPeer } from "./rosterStoryFixtures";

interface FakeQuery {
  readonly name: string;
  readonly args: { readonly teamId: string; readonly peerId?: string; readonly limit?: number };
}

interface FakeState {
  own: unknown;
  actors: Record<string, ReadonlyArray<ReintersectRosterPageRow>>;
  complete: boolean;
  stale: boolean;
  error: unknown;
  connectionError: unknown;
}

const fake = vi.hoisted(() => ({
  state: undefined as FakeState | undefined,
  queries: [] as FakeQuery[],
}));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

vi.mock("@reintersect/zero", () => ({
  CONNECT_ROSTER_LIMIT_MAX: 1000,
  queries: {
    connect: {
      forCircle: (args: unknown) => ({ name: "connect.forCircle", args }),
      reintersectRoster: (args: unknown) => ({ name: "connect.reintersectRoster", args }),
    },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (getter: () => FakeQuery | undefined) => ({
    get current() {
      const query = getter();

      if (query === undefined) return undefined;
      if (query.name === "connect.forCircle") return fake.state?.own;

      fake.queries.push(query);

      return fake.state?.actors[query.args.peerId ?? ""]?.slice(0, query.args.limit);
    },
    get complete() {
      return getter()?.name === "connect.forCircle" || fake.state?.complete;
    },
    get stale() {
      return fake.state?.stale;
    },
    get error() {
      return getter()?.name === "connect.forCircle"
        ? fake.state?.connectionError
        : fake.state?.error;
    },
  }),
}));

const ACME = storyReintersectPeer("peer-acme", "Acme");
const NORTHWIND = storyReintersectPeer("peer-northwind", "Northwind");
const state = $state<FakeState>({
  own: undefined,
  actors: {},
  complete: true,
  stale: false,
  error: undefined,
  connectionError: undefined,
});

const renderSidebar = () =>
  render(ReintersectRosterSidebar, { teamId: "team-1", slug: "partners" });

const listFor = (name: string) =>
  screen.getByRole("list", { name: m.connect_roster_list_label_reintersect({ name }) });

beforeEach(() => {
  state.own = storyReintersectConnection([ACME]);
  state.actors = { [ACME.id]: storyReintersectActors(14) };
  state.complete = true;
  state.stale = false;
  state.error = undefined;
  state.connectionError = undefined;
  fake.state = state;
  fake.queries = [];
});

afterEach(cleanup);

describe("the Reintersect roster sidebar", () => {
  it("shows eight projected actors without private profile links and links to settings", () => {
    renderSidebar();

    const list = listFor("Acme");

    expect(within(list).getAllByRole("listitem")).toHaveLength(8);
    expect(within(list).queryByRole("link")).toBeNull();
    expect(screen.getByText(m.connect_roster_count({ count: 14 }))).not.toBeNull();
    expect(screen.queryByText(m.connect_roster_count({ count: 8 }))).toBeNull();
    expect(screen.getByRole("link").getAttribute("href")).toBe("/settings/circle/partners/members");
    expect(fake.queries).toContainEqual({
      name: "connect.reintersectRoster",
      args: { teamId: "team-1", peerId: ACME.id, limit: 8 },
    });
    expect(fake.queries.some(({ args }) => args.limit === 1000)).toBe(true);
  });

  it("renders every live Reintersect peer, including peers beyond the first", () => {
    state.own = storyReintersectConnection([ACME, NORTHWIND]);
    state.actors[NORTHWIND.id] = storyReintersectActors(3, "northwind");

    renderSidebar();

    expect(screen.getAllByTestId("circle-sidebar-reintersect-roster")).toHaveLength(2);
    expect(within(listFor("Northwind")).getAllByRole("listitem")).toHaveLength(3);
    expect(within(listFor("Acme")).getAllByRole("listitem")).toHaveLength(8);
  });

  it("removes a later peer immediately after disconnect while keeping other peers", () => {
    state.own = storyReintersectConnection([ACME, NORTHWIND]);
    state.actors[NORTHWIND.id] = storyReintersectActors(3, "northwind");
    renderSidebar();

    flushSync(() => {
      state.own = storyReintersectConnection([ACME, { ...NORTHWIND, status: "disconnected" }]);
    });

    expect(
      screen.queryByText(m.connect_roster_title_reintersect({ name: "Northwind" })),
    ).toBeNull();
    expect(listFor("Acme")).not.toBeNull();
  });

  it.each(["own", "connection", "access"])("removes all peers when %s is revoked", (boundary) => {
    state.own = storyReintersectConnection([ACME, NORTHWIND]);
    state.actors[NORTHWIND.id] = storyReintersectActors(3, "northwind");
    renderSidebar();

    flushSync(() => {
      const own = storyReintersectConnection([ACME, NORTHWIND]);

      if (boundary === "access") state.own = undefined;
      if (boundary === "own") state.own = { ...own, status: "disconnected" };
      if (boundary === "connection") {
        state.own = { ...own, connection: { ...own.connection, status: "disconnected" } };
      }
    });

    expect(screen.queryByTestId("circle-sidebar-reintersect-roster")).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("does not present the query cap as an exact total", () => {
    state.actors[ACME.id] = storyReintersectActors(1000);
    renderSidebar();

    expect(screen.getByText(m.connect_roster_count_capped({ count: 999 }))).not.toBeNull();
    expect(screen.queryByText(m.connect_roster_count({ count: 1000 }))).toBeNull();
    expect(screen.getByRole("link")).not.toBeNull();
  });

  it("keeps cached identities but withholds the count until the query completes", () => {
    state.complete = false;
    renderSidebar();

    expect(within(listFor("Acme")).getAllByRole("listitem")).toHaveLength(8);
    expect(listFor("Acme").getAttribute("aria-busy")).toBe("true");
    expect(screen.queryByText(m.connect_roster_count({ count: 14 }))).toBeNull();
    expect(screen.queryByText(m.connect_roster_empty())).toBeNull();
  });

  it("distinguishes loading, empty, and errors, with a settings recovery link", () => {
    state.actors = {};
    state.complete = false;
    renderSidebar();

    expect(screen.getByRole("status").getAttribute("aria-busy")).toBe("true");
    expect(screen.queryByText(m.connect_roster_empty())).toBeNull();

    flushSync(() => {
      state.complete = true;
    });

    expect(screen.getByText(m.connect_roster_empty())).not.toBeNull();

    flushSync(() => {
      state.error = new Error("query failed");
    });

    expect(screen.getByRole("alert").textContent).toBe(m.connect_roster_load_failed());
    expect(screen.queryByText(m.connect_roster_empty())).toBeNull();
    expect(screen.getByRole("link")).not.toBeNull();
  });

  it("withholds stale identities and counts when the query context changes", () => {
    state.stale = true;
    renderSidebar();

    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByText(m.connect_roster_count({ count: 14 }))).toBeNull();
    expect(screen.getByRole("status")).not.toBeNull();
  });

  it("renders unnamed projected actors safely", () => {
    state.actors[ACME.id] = storyReintersectActors(1).map((actor) => ({
      ...actor,
      displayName: null,
    }));
    renderSidebar();

    expect(screen.getByText(m.connect_roster_unnamed_person())).not.toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it.each(["unconnected", "slack-only"])(
    "does not show a loading state for a complete %s circle",
    (kind) => {
      const own = storyReintersectConnection([]);
      state.own =
        kind === "unconnected"
          ? undefined
          : {
              ...own,
              connection: {
                ...own.connection,
                peers: [
                  ...own.connection.peers,
                  storyChatPeer({
                    id: "peer-slack",
                    provider: "slack",
                    displayName: "Slack",
                    channelName: "partners",
                    rosterCount: 14,
                  }),
                ],
              },
            };

      renderSidebar();

      expect(screen.queryByRole("status")).toBeNull();
      expect(screen.queryByTestId("circle-sidebar-reintersect-roster")).toBeNull();
    },
  );
});
