/// <reference types="jest" />

import type { PublicLinkRow, PublicRecapRow, WorkspacePublicRecap } from "./types";
import { m } from "@reintersect/copy/messages";
import { DateTime, Option } from "effect";
import {
  publicLinkItem,
  publicLinksListStatus,
  publicRecapItem,
  workspaceRecapItem,
  zeroListState,
} from "./publicLinkListItems";

jest.mock("@/lib/constants", () => ({ SHARE_URL: "https://shared.test" }));
jest.mock("@/components/calls/callLinks", () => ({
  publicRecapUrl: (token: string) => `https://shared.test/call/${token}`,
}));

const ORIGIN = "https://shared.test";

const TOKEN = "a".repeat(43);

const TEAM = { name: "Product", emoji: "🦊" };

const link = (overrides: Partial<PublicLinkRow> & Pick<PublicLinkRow, "id" | "kind">) => ({
  token: TOKEN,
  title: "Pricing for the beta",
  postId: "post-1",
  agentConversationId: null,
  createdAt: 1000,
  snapshotAt: 1000,
  team: TEAM,
  createdBy: null,
  ...overrides,
});

const recap = (overrides: Partial<PublicRecapRow> = {}) => ({
  id: "call-1",
  title: "Weekly sync",
  recapShareToken: "recap-token",
  recapSharedAt: 2000,
  createdAt: 500,
  team: TEAM,
  ...overrides,
});

const workspaceRecap = (overrides: Partial<WorkspacePublicRecap> = {}) => ({
  callId: "call-7",
  token: "recap-token",
  title: "Board prep",
  sharedAt: DateTime.unsafeMake(2500),
  sharedBy: { memberId: "member-2", name: "Theo Laurent" },
  circle: null,
  ...overrides,
});

const route = ({ url, sourceRoute, circle }: ReturnType<typeof publicLinkItem>) => ({
  url,
  sourceRoute,
  circle,
});

describe("publicLinkItem", () => {
  it("maps each kind to its public URL and the screen that opens it in the app", () => {
    expect(route(publicLinkItem(link({ id: "link-post", kind: "post" })))).toEqual({
      url: `${ORIGIN}/post/${TOKEN}`,
      sourceRoute: { pathname: "/conversation/[id]", params: { id: "post-1" } },
      circle: { name: "Product", emoji: "🦊" },
    });
    expect(route(publicLinkItem(link({ id: "link-decision", kind: "decision" })))).toEqual({
      url: `${ORIGIN}/decision/${TOKEN}`,
      sourceRoute: { pathname: "/conversation/[id]", params: { id: "post-1" } },
      circle: { name: "Product", emoji: "🦊" },
    });
    expect(
      route(
        publicLinkItem(
          link({
            id: "link-chat",
            kind: "agentChat",
            postId: null,
            agentConversationId: "conversation-1",
            team: null,
          }),
        ),
      ),
    ).toEqual({
      url: `${ORIGIN}/chat/${TOKEN}`,
      sourceRoute: { pathname: "/agent/[id]", params: { id: "conversation-1" } },
      circle: null,
    });
  });

  it("links a passport publicly without a screen to open it on", () => {
    expect(
      route(
        publicLinkItem(link({ id: "link-passport", kind: "passport", postId: null, team: null })),
      ),
    ).toEqual({
      url: `${ORIGIN}/passport/${TOKEN}`,
      sourceRoute: null,
      circle: null,
    });
  });

  it("links a story publicly under its circle without a screen to open it on", () => {
    expect(route(publicLinkItem(link({ id: "link-story", kind: "story", postId: null })))).toEqual({
      url: `${ORIGIN}/story/${TOKEN}`,
      sourceRoute: null,
      circle: { name: "Product", emoji: "🦊" },
    });
  });

  it("keeps a link in a circle you are not in, without a way to open it in the app", () => {
    expect(route(publicLinkItem(link({ id: "hidden-post", kind: "post", team: null })))).toEqual({
      url: `${ORIGIN}/post/${TOKEN}`,
      sourceRoute: null,
      circle: null,
    });
  });

  it("keeps when it was shared apart from when its snapshot was last taken", () => {
    expect(
      publicLinkItem(link({ id: "rotated", kind: "post", createdAt: 100, snapshotAt: 5000 })),
    ).toMatchObject({ sharedAt: 100, snapshotAt: 5000 });
  });

  it("maps the sharer and leaves a bare circle when it has no emoji", () => {
    const item = publicLinkItem(
      link({
        id: "link-post",
        kind: "post",
        team: { ...TEAM, emoji: "" },
        createdBy: { id: "member-1", user: { name: "", firstName: "Ana", lastName: "Kim" } },
      }),
    );

    expect(item).toMatchObject({
      circle: { name: "Product", emoji: null },
      sharer: { memberId: "member-1", name: "Ana Kim" },
    });
  });
});

describe("publicRecapItem", () => {
  it("opens the recap in the app and links its public page", () => {
    expect(Option.getOrThrow(publicRecapItem(recap()))).toEqual({
      id: "call-1",
      kind: "callRecap",
      title: "Weekly sync",
      url: `${ORIGIN}/call/recap-token`,
      sourceRoute: { pathname: "/call/[callId]/summary", params: { callId: "call-1" } },
      circle: { name: "Product", emoji: "🦊" },
      sharedAt: 2000,
      snapshotAt: 2000,
      sharer: null,
    });
  });

  it("names an untitled recap and leaves a recap outside your circles unopened", () => {
    expect(Option.getOrThrow(publicRecapItem(recap({ title: "  ", team: null })))).toMatchObject({
      title: m.calls_recap_call_title_fallback({ noun: "call" }),
      sourceRoute: null,
      circle: null,
    });
  });

  it("skips a call without a share token", () => {
    expect(Option.isNone(publicRecapItem(recap({ recapShareToken: null })))).toBe(true);
  });
});

describe("workspaceRecapItem", () => {
  it("shows who shared it and never opens the call in the app", () => {
    expect(workspaceRecapItem(workspaceRecap())).toEqual({
      id: "call-7",
      kind: "callRecap",
      title: "Board prep",
      url: `${ORIGIN}/call/recap-token`,
      sourceRoute: null,
      circle: null,
      sharedAt: 2500,
      snapshotAt: 2500,
      sharer: { memberId: "member-2", name: "Theo Laurent" },
    });
    expect(workspaceRecapItem(workspaceRecap({ title: null, sharedBy: null }))).toMatchObject({
      title: m.calls_recap_call_title_fallback({ noun: "call" }),
      sharer: null,
    });
  });
});

describe("publicLinksListStatus", () => {
  it("shows rows as soon as they arrive, even when a later page failed", () => {
    expect(publicLinksListStatus({ failed: true, settled: false, count: 2 })).toBe("ready");
    expect(publicLinksListStatus({ failed: false, settled: false, count: 2 })).toBe("ready");
  });

  it("fails, loads, or settles empty while there are no rows", () => {
    expect(publicLinksListStatus({ failed: true, settled: false, count: 0 })).toBe("failed");
    expect(publicLinksListStatus({ failed: false, settled: false, count: 0 })).toBe("loading");
    expect(publicLinksListStatus({ failed: false, settled: true, count: 0 })).toBe("ready");
  });
});

describe("zeroListState", () => {
  it("reads a Zero page's sync state and passes its paging through", () => {
    const requestMore = jest.fn();
    const item = publicLinkItem(link({ id: "link-post", kind: "post" }));

    const state = zeroListState({
      items: [item],
      page: { details: { type: "unknown" }, growing: true, requestMore },
    });

    expect(state).toMatchObject({ status: "ready", items: [item], loadingMore: true });
    state.loadMore();
    expect(requestMore).toHaveBeenCalledTimes(1);
    expect(
      zeroListState({
        items: [],
        page: { details: { type: "error" }, growing: false, requestMore },
      }).status,
    ).toBe("failed");
  });
});
