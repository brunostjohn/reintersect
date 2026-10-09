import type { ReadableGraph, ReadableGraphNode } from "@reintersect/agent-memory";
import type { PassportBearer } from "#schema/passport";
import type { PassportGraphNode, PassportMemberProfile } from "./types";
import { createHash } from "node:crypto";
import { memberGraphKey } from "@reintersect/agent-memory";
import { Array, HashMap, HashSet, Number, Option, Order, pipe, Record } from "effect";
import { PASSPORT_DEGREE_SALIENCE_WEIGHT, PASSPORT_FLOAT_DECIMALS } from "./constants";

const NODE_ID_LENGTH = 20;

export const passportNodeId = (orgId: string, key: string) =>
  createHash("sha256").update(`${orgId}\u001f${key}`).digest("hex").slice(0, NODE_ID_LENGTH);

const degreeByKey = (graph: ReadableGraph) =>
  pipe(
    graph.edges,
    Array.flatMap(({ source, target }) => [
      { key: source, neighbour: target },
      { key: target, neighbour: source },
    ]),
    Array.groupBy(({ key }) => key),
    Record.map((links) =>
      HashSet.size(HashSet.fromIterable(Array.map(links, (link) => link.neighbour))),
    ),
  );

const rawSalience = (node: ReadableGraphNode, degree: number) =>
  Math.log1p(node.mentions) + PASSPORT_DEGREE_SALIENCE_WEIGHT * Math.log1p(degree);

const bandOf = (node: ReadableGraphNode, selfKey: string) => {
  if (node.key === selfKey) return "self";
  if (node.touched) return "mine";
  if (node.inCircle) return "circles";
  return "unexplored";
};

const byDrawOrder = Order.combineAll([
  Order.mapInput(Order.number, (node: PassportGraphNode) => node.firstSeenAt),
  Order.mapInput(Order.reverse(Order.number), (node: PassportGraphNode) => node.salience),
  Order.mapInput(Order.string, (node: PassportGraphNode) => node.id),
]);

interface BuildPassportNodesOptions {
  readonly graph: ReadableGraph;
  readonly bearer: Pick<PassportBearer, "memberId" | "name" | "joinedAt">;
  readonly members: HashMap.HashMap<string, PassportMemberProfile>;
  readonly orgId: string;
}

export const buildPassportNodes = ({
  graph,
  bearer,
  members,
  orgId,
}: BuildPassportNodesOptions) => {
  const selfKey = memberGraphKey(bearer.memberId);
  const degrees = degreeByKey(graph);
  const degreeOf = (node: ReadableGraphNode) =>
    Option.getOrElse(Record.get(degrees, node.key), () => 0);

  const self = Option.getOrElse(
    Array.findFirst(graph.nodes, (node) => node.key === selfKey),
    () =>
      ({
        key: selfKey,
        name: bearer.name,
        type: "person",
        memberId: bearer.memberId,
        mentions: 0,
        firstSeenAt: new Date(bearer.joinedAt),
        touched: true,
        inCircle: false,
      }) satisfies ReadableGraphNode,
  );
  const others = Array.filter(graph.nodes, (node) => node.key !== selfKey);
  const peak = Array.reduce(others, 0, (most, node) =>
    Math.max(most, rawSalience(node, degreeOf(node))),
  );

  const salienceOf = (node: ReadableGraphNode) => {
    if (node.key === selfKey) return 1;
    if (peak === 0) return 0;
    return Number.round(rawSalience(node, degreeOf(node)) / peak, PASSPORT_FLOAT_DECIMALS);
  };

  const toGraphNode = (node: ReadableGraphNode) => {
    const band = bandOf(node, selfKey);
    const profile = pipe(
      Option.fromNullable(node.memberId),
      Option.flatMap((memberId) => HashMap.get(members, memberId)),
    );

    return {
      id: passportNodeId(orgId, node.key),
      key: node.key,
      name: Option.match(profile, { onNone: () => node.name, onSome: (member) => member.name }),
      type: node.type,
      band,
      salience: salienceOf(node),
      firstSeenAt: node.firstSeenAt.getTime(),
      memberId: node.memberId,
      avatar: Option.match(profile, { onNone: () => null, onSome: (member) => member.avatar }),
      mentions: node.mentions,
    } satisfies PassportGraphNode;
  };

  const nodes = Array.prepend(
    Array.sort(Array.map(others, toGraphNode), byDrawOrder),
    toGraphNode(self),
  );

  return {
    nodes,
    idOf: HashMap.fromIterable(Array.map(nodes, (node) => [node.key, node.id] as const)),
  };
};

export const passportNodeIndex = (nodes: ReadonlyArray<Pick<PassportGraphNode, "id">>) =>
  HashMap.fromIterable(Array.map(nodes, (node, index) => [node.id, index] as const));
