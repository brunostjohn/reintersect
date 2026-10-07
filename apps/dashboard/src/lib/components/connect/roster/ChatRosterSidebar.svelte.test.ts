import type { ChatRosterMember } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { cleanup, render, screen, within } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChatRosterSidebar from "./ChatRosterSidebar.svelte";
import { storyChatPeer, storyOwnPeer, storyRosterMembers } from "./rosterStoryFixtures";

interface FakeQuery {
  readonly name: string;
  readonly args: { readonly limit?: number };
}

const fake = vi.hoisted(() => ({
  own: undefined as unknown,
  people: [] as ReadonlyArray<ChatRosterMember>,
  rosterQueries: [] as Array<FakeQuery["args"]>,
}));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

vi.mock("@reintersect/zero", () => ({
  queries: {
    connect: {
      forCircle: (args: unknown) => ({ name: "connect.forCircle", args }),
      roster: (args: unknown) => ({ name: "connect.roster", args }),
    },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (getter: () => FakeQuery | undefined) => ({
    get current() {
      const query = getter();

      if (query?.name === "connect.forCircle") return fake.own;
      if (query?.name !== "connect.roster") return undefined;

      fake.rosterQueries.push(query.args);

      return fake.people.slice(0, query.args.limit);
    },
  }),
}));

const chatPeer = (rosterCount: number, status: "active" | "disconnected" = "active") =>
  storyChatPeer({
    id: "peer-discord",
    provider: "discord",
    displayName: "Acme",
    channelName: "partners",
    rosterCount,
    status,
    frozenAt: status === "disconnected" ? Date.UTC(2026, 8, 22) : null,
  });

const renderSidebar = () => render(ChatRosterSidebar, { teamId: "team-1", slug: "acme" });

beforeEach(() => {
  fake.rosterQueries = [];
});

afterEach(() => {
  cleanup();
  fake.own = undefined;
  fake.people = [];
});

describe("the circle sidebar chat roster", () => {
  it("lists the first people under the members with the provider glyph and a show all link", () => {
    fake.people = storyRosterMembers(14);
    fake.own = storyOwnPeer([chatPeer(14)]);

    renderSidebar();

    const list = screen.getByRole("list", { name: m.connect_roster_list_label_discord() });
    const people = within(list)
      .getAllByRole("listitem")
      .filter((row) => row.querySelector("a") === null);

    expect(screen.getByText(m.connect_roster_title_discord({ name: "Acme" }))).not.toBeNull();
    expect(people).toHaveLength(8);
    expect(people.every((row) => row.querySelector("svg.lucide-discord") !== null)).toBe(true);
    expect(
      screen
        .getByRole("link", { name: m.connect_roster_sidebar_show_all({ count: 14 }) })
        .getAttribute("href"),
    ).toBe("/settings/circle/acme/members");
    expect(fake.rosterQueries.at(-1)).toEqual({
      teamId: "team-1",
      peerId: "peer-discord",
      limit: 8,
    });
  });

  it("drops the show all link when everyone fits", () => {
    fake.people = storyRosterMembers(5);
    fake.own = storyOwnPeer([chatPeer(5)]);

    renderSidebar();

    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("renders nothing until roster rows exist", () => {
    fake.own = storyOwnPeer([chatPeer(14)]);

    renderSidebar();

    expect(screen.queryByTestId("circle-sidebar-chat-roster")).toBeNull();
  });

  it("renders nothing for a disconnected channel's frozen roster", () => {
    fake.people = storyRosterMembers(5);
    fake.own = storyOwnPeer([chatPeer(5, "disconnected")]);

    renderSidebar();

    expect(screen.queryByTestId("circle-sidebar-chat-roster")).toBeNull();
  });
});
