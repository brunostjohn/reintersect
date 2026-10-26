import type { ChatRosterPeer } from "$lib/components/connect/roster/types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  isRosterMention,
  mergeRosterMentions,
  parseRosterMentionId,
  rosterMentionCandidates,
  rosterMentionId,
  userGroupMentionCandidates,
} from "./rosterMentions";

const PEER: ChatRosterPeer = {
  id: "peerdiscord01",
  provider: "discord",
  displayName: "Acme",
  channelName: "general",
  rosterCount: 2,
  syncedAt: Date.UTC(2026, 9, 1),
  frozenAt: null,
  live: true,
};

const ROWS = [
  {
    id: "row-ada",
    externalUserId: "1103",
    displayName: "Ada Lovelace",
    avatarUrl: "https://cdn.example/ada.png",
    actorId: "actor-ada",
    isBot: false,
  },
  {
    id: "row-grace",
    externalUserId: "1104",
    displayName: "Grace Hopper",
    avatarUrl: null,
    actorId: null,
    isBot: false,
  },
];

describe("roster mention ids", () => {
  it("round-trips the provider, peer and external user, even when the user id holds a colon", () => {
    const id = rosterMentionId({ provider: "slack", peerId: PEER.id, externalUserId: "T01:U02" });

    expect(Option.getOrNull(parseRosterMentionId(id))).toEqual({
      provider: "slack",
      peerId: PEER.id,
      externalUserId: "T01:U02",
    });
  });

  it("leaves member ids and malformed roster ids alone", () => {
    expect(Option.isNone(parseRosterMentionId("member-1"))).toBe(true);
    expect(Option.isNone(parseRosterMentionId("roster:discord::1103"))).toBe(true);
    expect(Option.isNone(parseRosterMentionId(`roster:teams:${PEER.id}:1103`))).toBe(true);
    expect(isRosterMention({ id: "member-1", type: "person", text: "Ada" })).toBe(false);
    expect(
      isRosterMention({
        id: rosterMentionId({ provider: "discord", peerId: "p", externalUserId: "u" }),
        type: "circle",
        text: "x",
      }),
    ).toBe(false);
  });
});

describe("apps and user groups", () => {
  const SLACK_PEER: ChatRosterPeer = { ...PEER, id: "peerslack01", provider: "slack" };

  it("labels an app in the channel as an app", () => {
    const [pager] = rosterMentionCandidates({
      peer: SLACK_PEER,
      rows: [
        {
          id: "row-pager",
          externalUserId: "U0PAGER",
          displayName: "Pager",
          avatarUrl: null,
          actorId: null,
          isBot: true,
        },
      ],
    });

    expect(pager?.item).toEqual({
      id: `roster:slack:${SLACK_PEER.id}:U0PAGER`,
      type: "person",
      text: "Pager",
      imageUrl: null,
      subtitle: "App · #general on Slack",
    });
  });

  it("offers a Slack user group by its handle and resolves through the roster id", () => {
    const [oncall] = userGroupMentionCandidates({
      peer: SLACK_PEER,
      groups: [
        {
          externalGroupId: "S0ONCALL",
          handle: "rocicorp-oncall",
          displayName: "Rocicorp on-call",
          actorId: "actor-oncall",
        },
      ],
    });

    expect(oncall).toEqual({
      actorId: "actor-oncall",
      item: {
        id: `roster:slack:${SLACK_PEER.id}:S0ONCALL`,
        type: "person",
        text: "rocicorp-oncall",
        imageUrl: null,
        subtitle: "Rocicorp on-call · User group on Slack",
      },
    });
    expect(Option.getOrNull(parseRosterMentionId(oncall?.item.id ?? ""))).toEqual({
      provider: "slack",
      peerId: SLACK_PEER.id,
      externalUserId: "S0ONCALL",
    });
  });
});

describe("rosterMentionCandidates", () => {
  it("maps roster rows to person items labelled with the channel", () => {
    const candidates = rosterMentionCandidates({ peer: PEER, rows: ROWS });

    expect(candidates).toEqual([
      {
        actorId: "actor-ada",
        item: {
          id: `roster:discord:${PEER.id}:1103`,
          type: "person",
          text: "Ada Lovelace",
          imageUrl: "https://cdn.example/ada.png",
          subtitle: "#general on Discord",
        },
      },
      {
        actorId: null,
        item: {
          id: `roster:discord:${PEER.id}:1104`,
          type: "person",
          text: "Grace Hopper",
          imageUrl: null,
          subtitle: "#general on Discord",
        },
      },
    ]);
    expect(candidates.every(({ item }) => isRosterMention(item))).toBe(true);
  });

  it("hides roster people already listed by their actor", () => {
    const candidates = rosterMentionCandidates({ peer: PEER, rows: ROWS });
    const items = [
      { id: "actor-ada", type: "person" as const, text: "Ada Lovelace" },
      { id: "actor-grace", type: "circle" as const, text: "Grace's circle" },
    ];

    expect(mergeRosterMentions({ items, candidates, query: "a" }).map(({ id }) => id)).toEqual([
      "actor-ada",
      `roster:discord:${PEER.id}:1104`,
      "actor-grace",
    ]);
  });

  it("preserves ranked people while inserting roster people before weaker matches", () => {
    const candidates = rosterMentionCandidates({ peer: PEER, rows: ROWS });
    const items = [
      { id: "member-lady-ada", type: "person" as const, text: "Lady Ada" },
      { id: "member-ada-king", type: "person" as const, text: "Ada King" },
    ];

    expect(mergeRosterMentions({ items, candidates, query: "ada" }).map(({ id }) => id)).toEqual([
      "member-lady-ada",
      "member-ada-king",
      `roster:discord:${PEER.id}:1103`,
      `roster:discord:${PEER.id}:1104`,
    ]);
  });

  it("keeps surname matches above content when roster people arrive", () => {
    const items = [
      { id: "austin", type: "person" as const, text: "Austin Powers" },
      { id: "post", type: "post" as const, text: "Powers roadmap" },
    ];
    const candidates = [
      {
        actorId: null,
        item: { id: "roster-person", type: "person" as const, text: "Sam Powers" },
      },
    ];

    expect(mergeRosterMentions({ items, candidates, query: "powers" }).map(({ id }) => id)).toEqual(
      ["austin", "roster-person", "post"],
    );
  });

  it("preserves parent frecency ordering and exact matches when inserting roster people", () => {
    const items = [
      { id: "exact", type: "post" as const, text: "Powers" },
      { id: "frecent", type: "post" as const, text: "Powers roadmap" },
      { id: "austin", type: "person" as const, text: "Austin Powers" },
    ];
    const candidates = [
      {
        actorId: null,
        item: { id: "roster-person", type: "person" as const, text: "Sam Powers" },
      },
    ];

    const merged = mergeRosterMentions({ items, candidates, query: "powers" });

    expect(merged.map(({ id }) => id)).toEqual(["exact", "roster-person", "frecent", "austin"]);
    expect(merged.filter(({ id }) => id !== "roster-person")).toEqual(items);
  });

  it("keeps the listed order when the roster adds nobody", () => {
    const items = [
      { id: "member-2", type: "person" as const, text: "Zed" },
      { id: "member-1", type: "person" as const, text: "Ada" },
    ];

    expect(mergeRosterMentions({ items, candidates: [], query: "ada" })).toEqual(items);
  });
});
