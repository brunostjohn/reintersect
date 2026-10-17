import type { Passport, PassportNode } from "@reintersect/effect/types";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { PUBLIC_PASSPORT_NODE_LIMIT, scrubPassport } from "@reintersect/effect/publicLinks";
import { PublicPassportPayloadSchema } from "@reintersect/effect/types";
import { Array, Schema } from "effect";
import {
  PASSPORT_CLUSTER_LIMIT,
  PASSPORT_EDGE_LIMIT,
  PASSPORT_PEOPLE_LIMIT,
} from "#passport/constants";
import { PUBLIC_LINK_SNAPSHOT_MAX_BYTES } from "./constants";

const SNAPSHOT_BUDGET = PUBLIC_LINK_SNAPSHOT_MAX_BYTES * 0.8;

const SHOWN_PEOPLE = 1000;

const RAW_NODE_COUNT = PUBLIC_PASSPORT_NODE_LIMIT * 3;

const SEEN_AT = Date.UTC(2031, 11, 31, 23, 59, 59, 999);

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const SALT = "Q2xhdWRlIGNvdWxkIGJlIGEgdmVyeSBsb25nIHRva2Vu";

const memberIdOf = (index: number) => `cm9x2k3l4${index.toString().padStart(16, "0")}`;

const avatarOf = (index: number) => ({
  image: `https://cdn.reintersect.com/userProfiles/${memberIdOf(index)}/${memberIdOf(index)}.webp`,
  imageTransformedAt: SEEN_AT,
});

const longName = (index: number) => `Maximiliana Featherstonehaugh ${index}`;

const coordinate = (index: number) => -3.0123 + (index % 9973) / 10_000;

const bandAt = (index: number) => {
  if (index === 0) return "self";
  if (index <= SHOWN_PEOPLE) return "mine";
  if (index < PUBLIC_PASSPORT_NODE_LIMIT) return index % 2 === 0 ? "mine" : "circles";
  return "unexplored";
};

const nodeAt = (index: number) => {
  const person = index <= SHOWN_PEOPLE;

  return {
    id: index.toString(16).padStart(20, "0"),
    name: person ? longName(index) : `Organisation number ${index}`,
    type: person ? "person" : "organisation",
    band: bandAt(index),
    angle: coordinate(index),
    radius: 0.9599,
    span: 0.0123,
    salience: index <= SHOWN_PEOPLE ? 0.9999 : 0.1 + (index % 8999) / 10_000,
    territory: index % (PASSPORT_CLUSTER_LIMIT + 1),
    firstSeenAt: SEEN_AT,
    memberId: person ? memberIdOf(index) : null,
    avatar: person ? avatarOf(index) : null,
  } satisfies PassportNode;
};

const worstCasePassport = {
  bearer: {
    memberId: memberIdOf(0),
    name: longName(0),
    firstName: "Maximiliana",
    avatar: avatarOf(0),
    joinedAt: SEEN_AT,
    workspace: { name: "Featherstonehaugh Holdings", logo: avatarOf(0) },
  },
  timeline: { startAt: SEEN_AT, endAt: SEEN_AT },
  readout: {
    circles: 200,
    circleJoinedAt: Array.makeBy(200, () => SEEN_AT),
    people: SHOWN_PEOPLE,
    things: RAW_NODE_COUNT - SHOWN_PEOPLE - 1,
  },
  territories: Array.makeBy(PASSPORT_CLUSTER_LIMIT + 1, (id) => ({
    id,
    kind: "cluster" as const,
    name: `Territory number ${id}`,
    angleStart: -3.0123,
    angleEnd: 3.0123,
    size: RAW_NODE_COUNT,
    affinity: 0.1234,
  })),
  nodes: Array.makeBy(RAW_NODE_COUNT, nodeAt),
  edges: Array.makeBy(PASSPORT_EDGE_LIMIT, (index) => ({
    source: index % PUBLIC_PASSPORT_NODE_LIMIT,
    target: (index * 37 + 11) % PUBLIC_PASSPORT_NODE_LIMIT,
    relation: "collaborates_closely_with",
    firstSeenAt: SEEN_AT,
  })),
  chapters: {
    people: Array.makeBy(PASSPORT_PEOPLE_LIMIT, (index) => ({
      memberId: memberIdOf(index + 1),
      node: index + 1,
      name: longName(index + 1),
      avatar: avatarOf(index + 1),
      score: 123.4567,
      sharedConversations: 9999,
      sharedDecisions: 9999,
      sharedCalls: 9999,
      directMessages: 9999,
    })),
    territory: Array.makeBy(3, (id) => id),
    decisions: {
      shaped: 9999,
      owned: 9999,
      kept: 9999,
      weekly: Array.makeBy(5 * 53, (week) => ({
        weekStart: SEEN_AT - week * WEEK_MS,
        shaped: 99,
        owned: 99,
        kept: 99,
      })),
    },
  },
} satisfies Passport;

describe("passport snapshot size", () => {
  it.each([false, true])(
    "keeps a passport at the node and edge caps well under the snapshot limit (showPeople %s)",
    (showPeople) => {
      const passport = scrubPassport(worstCasePassport, { showPeople, salt: SALT });
      const json = Schema.encodeSync(Schema.parseJson(PublicPassportPayloadSchema))({
        passport,
        showPeople,
      });

      expect(passport.nodes).toHaveLength(PUBLIC_PASSPORT_NODE_LIMIT);
      expect(passport.edges).toHaveLength(PASSPORT_EDGE_LIMIT);
      expect(Buffer.byteLength(json)).toBeLessThan(SNAPSHOT_BUDGET);
    },
  );
});
