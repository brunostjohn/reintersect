import type { ReadableGraph, ReadableGraphNode } from "@reintersect/agent-memory";
import type { PassportMemberProfile } from "./types";
import { createHash } from "node:crypto";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashMap, Option, Order } from "effect";
import { buildPassportNodes, passportNodeId, passportNodeIndex } from "./nodes";

const ORG_ID = "org-1";

const BEARER = { memberId: "bearer", name: "Bruno St John", joinedAt: Date.UTC(2026, 0, 1) };

const day = (offset: number) => new Date(Date.UTC(2026, 0, 1 + offset));

const graphNode = (key: string, overrides: Partial<ReadableGraphNode> = {}) =>
  ({
    key,
    name: key.slice(5),
    type: "project",
    memberId: null,
    mentions: 1,
    firstSeenAt: day(1),
    touched: false,
    inCircle: false,
    ...overrides,
  }) satisfies ReadableGraphNode;

const edge = (source: string, target: string) => ({
  source,
  target,
  relation: "works_on",
  count: 1,
  firstSeenAt: day(2),
});

const MEMBERS = HashMap.fromIterable<string, PassportMemberProfile>([
  ["bearer", { name: "Bruno", avatar: { image: "users/bruno.png", imageTransformedAt: 5 } }],
  ["fabia", { name: "Fabia Profile", avatar: null }],
]);

const build = (graph: ReadableGraph) =>
  buildPassportNodes({ graph, bearer: BEARER, members: MEMBERS, orgId: ORG_ID });

describe("passport nodes", () => {
  it("derives the node id from the org and key", () => {
    const expected = createHash("sha256")
      .update("org-1\u001fname:atlas")
      .digest("hex")
      .slice(0, 20);

    expect(passportNodeId(ORG_ID, "name:atlas")).toBe(expected);
    expect(passportNodeId(ORG_ID, "name:atlas")).toMatch(/^[0-9a-f]{20}$/);
    expect(passportNodeId("org-2", "name:atlas")).not.toBe(expected);
  });

  it("synthesises the self node when the graph has none", () => {
    const { nodes, idOf } = build({ nodes: [graphNode("name:atlas")], edges: [], coMentions: [] });

    expect(nodes[0]).toStrictEqual({
      id: passportNodeId(ORG_ID, "member:bearer"),
      key: "member:bearer",
      name: "Bruno",
      type: "person",
      band: "self",
      salience: 1,
      firstSeenAt: BEARER.joinedAt,
      memberId: "bearer",
      avatar: { image: "users/bruno.png", imageTransformedAt: 5 },
      mentions: 0,
    });
    expect(HashMap.get(idOf, "member:bearer")).toStrictEqual(Option.some(nodes[0].id));
  });

  it("keeps an existing self node first with the self band", () => {
    const self = graphNode("member:bearer", {
      type: "person",
      memberId: "bearer",
      mentions: 9,
      firstSeenAt: day(5),
    });
    const { nodes } = build({ nodes: [graphNode("name:atlas"), self], edges: [], coMentions: [] });

    expect(nodes).toHaveLength(2);
    expect(nodes[0]).toMatchObject({
      key: "member:bearer",
      band: "self",
      mentions: 9,
      salience: 1,
    });
  });

  it("bands touched before circles before unexplored", () => {
    const { nodes } = build({
      nodes: [
        graphNode("name:both", { touched: true, inCircle: true }),
        graphNode("name:circle", { inCircle: true }),
        graphNode("name:far"),
      ],
      edges: [],
      coMentions: [],
    });
    const bandOf = (key: string) =>
      Array.findFirst(nodes, (node) => node.key === key).pipe(Option.map((node) => node.band));

    expect(bandOf("name:both")).toStrictEqual(Option.some("mine"));
    expect(bandOf("name:circle")).toStrictEqual(Option.some("circles"));
    expect(bandOf("name:far")).toStrictEqual(Option.some("unexplored"));
  });

  it("scores salience from mentions and distinct neighbours", () => {
    const { nodes } = build({
      nodes: [
        graphNode("name:hub", { mentions: 4 }),
        graphNode("name:left", { mentions: 1 }),
        graphNode("name:right", { mentions: 1 }),
      ],
      edges: [edge("name:hub", "name:left"), edge("name:right", "name:hub")],
      coMentions: [],
    });
    const salienceOf = (key: string) =>
      Array.findFirst(nodes, (node) => node.key === key).pipe(Option.map((node) => node.salience));
    const hub = Math.log1p(4) + 0.5 * Math.log1p(2);
    const leaf = Math.log1p(1) + 0.5 * Math.log1p(1);

    expect(salienceOf("name:hub")).toStrictEqual(Option.some(1));
    expect(salienceOf("name:left")).toStrictEqual(
      Option.some(Math.round((leaf / hub) * 10_000) / 10_000),
    );
    expect(salienceOf("member:bearer")).toStrictEqual(Option.some(1));
  });

  it("gives every non-self node zero salience when nothing scores", () => {
    const { nodes } = build({
      nodes: [graphNode("name:quiet", { mentions: 0 }), graphNode("name:still", { mentions: 0 })],
      edges: [],
      coMentions: [],
    });

    expect(Array.map(nodes, (node) => node.salience)).toStrictEqual([1, 0, 0]);
  });

  it("takes member-linked names and avatars from the member profiles", () => {
    const { nodes } = build({
      nodes: [
        graphNode("member:fabia", { name: "fabia graph", type: "person", memberId: "fabia" }),
        graphNode("member:gone", { name: "Gone Graph", type: "person", memberId: "gone" }),
      ],
      edges: [],
      coMentions: [],
    });
    const byKey = (key: string) => Array.findFirst(nodes, (node) => node.key === key);

    expect(
      byKey("member:fabia").pipe(Option.map(({ name, avatar }) => ({ name, avatar }))),
    ).toStrictEqual(Option.some({ name: "Fabia Profile", avatar: null }));
    expect(
      byKey("member:gone").pipe(Option.map(({ name, avatar }) => ({ name, avatar }))),
    ).toStrictEqual(Option.some({ name: "Gone Graph", avatar: null }));
  });

  it("orders self first, then first seen, salience and id", () => {
    const { nodes } = build({
      nodes: [
        graphNode("name:late", { firstSeenAt: day(9), mentions: 9 }),
        graphNode("name:early-quiet", { firstSeenAt: day(1), mentions: 1 }),
        graphNode("name:early-loud", { firstSeenAt: day(1), mentions: 7 }),
        graphNode("name:tie-a", { firstSeenAt: day(3), mentions: 2 }),
        graphNode("name:tie-b", { firstSeenAt: day(3), mentions: 2 }),
      ],
      edges: [],
      coMentions: [],
    });
    const ties = Array.sort(
      [passportNodeId(ORG_ID, "name:tie-a"), passportNodeId(ORG_ID, "name:tie-b")],
      Order.string,
    );

    expect(Array.map(nodes, (node) => node.id)).toStrictEqual([
      passportNodeId(ORG_ID, "member:bearer"),
      passportNodeId(ORG_ID, "name:early-loud"),
      passportNodeId(ORG_ID, "name:early-quiet"),
      ...ties,
      passportNodeId(ORG_ID, "name:late"),
    ]);
  });

  it("ignores the input order of the graph", () => {
    const graphNodes = Array.makeBy(12, (index) =>
      graphNode(`name:n${index}`, { mentions: index % 4, firstSeenAt: day(index % 3) }),
    );
    const edges = [edge("name:n1", "name:n2"), edge("name:n3", "name:n1")];

    expect(build({ nodes: Array.reverse(graphNodes), edges, coMentions: [] }).nodes).toStrictEqual(
      build({ nodes: graphNodes, edges, coMentions: [] }).nodes,
    );
  });

  it("indexes nodes by id", () => {
    const { nodes } = build({ nodes: [graphNode("name:atlas")], edges: [], coMentions: [] });
    const index = passportNodeIndex(nodes);

    expect(HashMap.get(index, nodes[1].id)).toStrictEqual(Option.some(1));
    expect(HashMap.get(index, "missing")).toStrictEqual(Option.none());
  });
});
