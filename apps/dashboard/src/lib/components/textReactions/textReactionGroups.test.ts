import type { TeamReactionRow } from "./types.ts";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { type TextAnchor, textAnchorKey } from "@reintersect/tiptap/isomorphic";
import { describe, expect, it } from "vitest";
import { type ReactionActor, teamReactionActor } from "$lib/components/reactions/reactionActors";
import {
  groupTextReactions,
  orphanedTextAnchorKeys,
  summarizeReactors,
} from "./textReactionGroups.ts";

const SHIP_ANCHOR = { exact: "ship it", prefix: "Let's ", suffix: " on Friday", start: 6 };
const FRIDAY_ANCHOR = { exact: "Friday", prefix: "ship it on ", suffix: ".", start: 17 };
const SHIP_KEY = textAnchorKey(SHIP_ANCHOR);
const FRIDAY_KEY = textAnchorKey(FRIDAY_ANCHOR);

interface ReactionOptions {
  id: string;
  person: string;
  emoji: string;
  anchor?: unknown;
}

const reaction = ({ id, person, emoji, anchor = null }: ReactionOptions): TeamReactionRow => ({
  id,
  emoji,
  anchor,
  createdByTeamMember: {
    member: {
      id: `member-${person}`,
      user: { id: `user-${person}`, firstName: person, lastName: null },
    },
  },
});

describe("groupTextReactions", () => {
  it("ignores whole reactions and undecodable anchors", () => {
    expect(
      groupTextReactions({
        reactions: [
          reaction({ id: "r1", person: "ada", emoji: "👍" }),
          reaction({ id: "r2", person: "ada", emoji: "👀", anchor: { exact: 4 } }),
        ],
        actorOf: teamReactionActor,
        viewerKey: "user-ada",
      }),
    ).toEqual([]);
  });

  it("groups by anchor key in document order with one row per emoji", () => {
    const groups = groupTextReactions({
      reactions: [
        reaction({ id: "r1", person: "ada", emoji: "🔥", anchor: FRIDAY_ANCHOR }),
        reaction({ id: "r2", person: "ada", emoji: "👍", anchor: SHIP_ANCHOR }),
        reaction({ id: "r3", person: "grace", emoji: "👍", anchor: SHIP_ANCHOR }),
        reaction({ id: "r4", person: "grace", emoji: "🎉", anchor: SHIP_ANCHOR }),
        reaction({ id: "r5", person: "grace", emoji: "👍" }),
      ],
      actorOf: teamReactionActor,
      viewerKey: "user-ada",
    });

    expect(groups.map(({ key }) => key)).toEqual([SHIP_KEY, FRIDAY_KEY]);
    expect(groups[0]?.anchor).toEqual(SHIP_ANCHOR);
    expect(
      groups[0]?.rows.map(({ emoji, actors, myReactionId }) => ({
        emoji,
        people: actors.map(({ memberId }) => memberId),
        myReactionId,
      })),
    ).toEqual([
      { emoji: "👍", people: ["member-ada", "member-grace"], myReactionId: "r2" },
      { emoji: "🎉", people: ["member-grace"], myReactionId: null },
    ]);
    expect(groups[1]?.rows).toMatchObject([{ emoji: "🔥", myReactionId: "r1" }]);
  });

  it("names the agent's row Reintersect and never counts it as the viewer's", () => {
    const [group] = groupTextReactions({
      reactions: [
        { id: "r1", emoji: "👀", anchor: SHIP_ANCHOR, actorId: CIRCLE_AGENT_ACTOR_ID },
        reaction({ id: "r2", person: "ada", emoji: "👀", anchor: SHIP_ANCHOR }),
      ],
      actorOf: teamReactionActor,
      viewerKey: "user-ada",
    });
    const [row] = group?.rows ?? [];

    expect(row?.actors.map(({ actorId, memberId }) => actorId ?? memberId)).toEqual([
      CIRCLE_AGENT_ACTOR_ID,
      "member-ada",
    ]);
    expect(row?.myReactionId).toBe("r2");
    expect(summarizeReactors({ actors: row?.actors ?? [], viewerKey: "user-ada" })).toBe(
      "Reintersect and You",
    );
  });

  it("never marks a reaction as mine without a viewer", () => {
    const [group] = groupTextReactions({
      reactions: [reaction({ id: "r1", person: "ada", emoji: "👍", anchor: SHIP_ANCHOR })],
      actorOf: teamReactionActor,
      viewerKey: undefined,
    });

    expect(group?.rows[0]?.myReactionId).toBeNull();
  });
});

describe("groupTextReactions for other surfaces", () => {
  interface GuestRow {
    id: string;
    emoji: string;
    anchor: TextAnchor;
    identity: string;
    name: string;
  }

  const guestActor = ({ id, anchor, identity, name }: GuestRow): ReactionActor => ({
    id,
    userId: identity,
    firstName: name,
    lastName: null,
    anchorKeys: [textAnchorKey(anchor)],
    hasWholeReaction: false,
  });

  const rows: readonly GuestRow[] = [
    { id: "c1", emoji: "👍", anchor: SHIP_ANCHOR, identity: "guest-1", name: "Ada" },
    { id: "c2", emoji: "👍", anchor: SHIP_ANCHOR, identity: "member-2", name: "Grace" },
  ];

  it("groups rows through the surface's own actor mapping", () => {
    const [group] = groupTextReactions({
      reactions: rows,
      actorOf: guestActor,
      viewerKey: "member-2",
    });

    expect(group?.rows).toMatchObject([
      { emoji: "👍", actors: [{ userId: "guest-1" }, { userId: "member-2" }], myReactionId: "c2" },
    ]);
  });

  it("prefixes group keys so two surfaces on one page never share a key", () => {
    const chat = groupTextReactions({
      reactions: rows,
      actorOf: guestActor,
      viewerKey: undefined,
      keyPrefix: "chat:m1:",
    });
    const transcript = groupTextReactions({
      reactions: rows,
      actorOf: guestActor,
      viewerKey: undefined,
      keyPrefix: "seg:4:",
    });

    expect(chat[0]?.key).toBe(`chat:m1:${SHIP_KEY}`);
    expect(transcript[0]?.key).toBe(`seg:4:${SHIP_KEY}`);
  });
});

describe("orphanedTextAnchorKeys", () => {
  const groups = groupTextReactions({
    reactions: [
      reaction({ id: "r1", person: "ada", emoji: "👍", anchor: SHIP_ANCHOR }),
      reaction({ id: "r2", person: "ada", emoji: "🔥", anchor: FRIDAY_ANCHOR }),
    ],
    actorOf: teamReactionActor,
    viewerKey: "user-ada",
  });

  it("reports nothing before the body has resolved", () => {
    expect(orphanedTextAnchorKeys({ groups, resolvedKeys: null })).toEqual(new Set());
  });

  it("reports groups whose anchor did not resolve", () => {
    expect(orphanedTextAnchorKeys({ groups, resolvedKeys: new Set([SHIP_KEY, "extra"]) })).toEqual(
      new Set([FRIDAY_KEY]),
    );
  });
});

describe("summarizeReactors", () => {
  const actor = (person: string) => ({
    id: `reaction-${person}`,
    userId: `user-${person}`,
    memberId: `member-${person}`,
    firstName: person,
    lastName: null,
    anchorKeys: [],
    hasWholeReaction: false,
  });

  it("names one or two people", () => {
    expect(summarizeReactors({ actors: [actor("Ada")], viewerKey: undefined })).toBe("Ada");
    expect(
      summarizeReactors({ actors: [actor("Ada"), actor("Grace")], viewerKey: "user-Grace" }),
    ).toBe("Ada and You");
  });

  it("counts everyone after the first two", () => {
    expect(
      summarizeReactors({
        actors: [actor("Ada"), actor("Grace"), actor("Linus"), actor("Barbara")],
        viewerKey: undefined,
      }),
    ).toBe("Ada, Grace and 2 more");
  });

  it("falls back when a person has no name", () => {
    expect(
      summarizeReactors({ actors: [{ ...actor("x"), firstName: null }], viewerKey: undefined }),
    ).toBe("Someone");
  });
});
