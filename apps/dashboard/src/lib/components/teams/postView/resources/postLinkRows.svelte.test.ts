import type { PostLinkRowData } from "./PostLinkResourceRow.svelte";
import { describe, expect, it } from "vitest";
import { ledgerLinkRow, postLinkRow, strongestPerPost } from "./postLinkRows";

const TEAM = { emoji: "🛠️", name: "Platform", slug: "platform" };

const titleDoc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const row = (
  kind: PostLinkRowData["kind"],
  direction: PostLinkRowData["direction"],
  score: number,
  ids: { from: string; to: string },
) =>
  postLinkRow({
    direction,
    fromPostId: ids.from,
    id: `${kind}:${ids.from}:${ids.to}`,
    kind,
    post: {
      id: direction === "mentionedIn" ? ids.from : ids.to,
      title: titleDoc("A post"),
      teamId: "team-9",
      team: TEAM,
    },
    reason: kind === "mention" ? null : `${kind} reason`,
    score,
    toPostId: ids.to,
  })[0] as PostLinkRowData;

describe("postLinkRow", () => {
  it("drops a row whose post or circle did not sync", () => {
    expect(
      postLinkRow({
        direction: "related",
        fromPostId: "a",
        id: "link",
        kind: "similar",
        post: null,
        toPostId: "b",
      }),
    ).toStrictEqual([]);
    expect(
      postLinkRow({
        direction: "related",
        fromPostId: "a",
        id: "link",
        kind: "similar",
        post: { id: "b", title: titleDoc("A post"), teamId: "team-9" },
        toPostId: "b",
      }),
    ).toStrictEqual([]);
  });

  it("builds the conversation path and keeps the reason", () => {
    expect(row("similar", "related", 0.8, { from: "a", to: "b" })).toMatchObject({
      circleEmoji: "🛠️",
      circleName: "Platform",
      href: "/circles/platform/conversation/b",
      reason: "similar reason",
      teamId: "team-9",
      title: "A post",
    });
  });
});

describe("ledgerLinkRow", () => {
  const link = (kind: PostLinkRowData["kind"]) => ({
    fromPostId: "a",
    id: `${kind}-link`,
    kind,
    reason: kind === "mention" ? null : `${kind} reason`,
    score: kind === "mention" ? null : 0.7,
    toPostId: "b",
  });

  it("names the direction of a mention by the end the ledger carries it on", () => {
    expect(
      ledgerLinkRow({
        flow: "outgoing",
        link: link("mention"),
        post: { id: "b", title: titleDoc("A post"), teamId: "team-9", team: TEAM },
      })[0],
    ).toMatchObject({
      direction: "mentions",
      kind: "mention",
      href: "/circles/platform/conversation/b",
    });
    expect(
      ledgerLinkRow({
        flow: "incoming",
        link: link("mention"),
        post: { id: "a", title: titleDoc("A post"), teamId: "team-9", team: TEAM },
      })[0],
    ).toMatchObject({ direction: "mentionedIn", kind: "mention" });
  });

  it("calls a derived link related whichever end it arrives on and keeps its reason", () => {
    expect(
      ledgerLinkRow({
        flow: "incoming",
        link: link("memory"),
        post: { id: "a", title: titleDoc("A post"), teamId: "team-9", team: TEAM },
      })[0],
    ).toMatchObject({ direction: "related", kind: "memory", reason: "memory reason", score: 0.7 });
  });

  it("drops a link whose far post did not sync", () => {
    expect(
      ledgerLinkRow({ flow: "outgoing", link: link("similar"), post: undefined }),
    ).toStrictEqual([]);
  });
});

describe("strongestPerPost", () => {
  it("keeps one row per other post across kinds and directions", () => {
    const rows = [
      row("memory", "related", 0.6, { from: "a", to: "b" }),
      row("similar", "related", 0.9, { from: "b", to: "a" }),
      row("mention", "mentions", 0, { from: "a", to: "b" }),
    ];

    const kept = strongestPerPost(rows, "a");

    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ kind: "mention", direction: "mentions" });
  });

  it("prefers the memory kind over the similar kind and the higher score inside a kind", () => {
    const kept = strongestPerPost(
      [
        row("similar", "related", 0.9, { from: "a", to: "b" }),
        row("memory", "related", 0.6, { from: "a", to: "b" }),
        row("similar", "related", 0.4, { from: "a", to: "c" }),
        row("similar", "related", 0.7, { from: "a", to: "c" }),
      ],
      "a",
    );

    expect(kept.map(({ kind, score }) => [kind, score])).toStrictEqual([
      ["memory", 0.6],
      ["similar", 0.7],
    ]);
  });
});
