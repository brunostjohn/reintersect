import type { ChatRosterPeer } from "$lib/components/connect/roster/types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  isRosterMention,
  mergeRosterMentions,
  parseRosterMentionId,
  rosterMentionCandidates,
  rosterMentionId,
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
  },
  {
    id: "row-grace",
    externalUserId: "1104",
    displayName: "Grace Hopper",
    avatarUrl: null,
    actorId: null,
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
      "actor-grace",
      `roster:discord:${PEER.id}:1104`,
    ]);
  });

  it("ranks roster people by how well their names match, after equal matches already listed", () => {
    const candidates = rosterMentionCandidates({ peer: PEER, rows: ROWS });
    const items = [
      { id: "member-lady-ada", type: "person" as const, text: "Lady Ada" },
      { id: "member-ada-king", type: "person" as const, text: "Ada King" },
    ];

    expect(mergeRosterMentions({ items, candidates, query: "ada" }).map(({ id }) => id)).toEqual([
      "member-ada-king",
      `roster:discord:${PEER.id}:1103`,
      "member-lady-ada",
      `roster:discord:${PEER.id}:1104`,
    ]);
  });

  it("keeps the listed order when the roster adds nobody", () => {
    const items = [
      { id: "member-2", type: "person" as const, text: "Zed" },
      { id: "member-1", type: "person" as const, text: "Ada" },
    ];

    expect(mergeRosterMentions({ items, candidates: [], query: "ada" })).toEqual(items);
  });
});
