import type {
  Passport,
  PassportBand,
  PassportBearer,
  PassportEdge,
  PassportNode,
  PassportPerson,
  PassportTerritory,
} from "#types/passport";
import { Array, Hash, HashMap, HashSet, Option, Order, pipe } from "effect";

export const PUBLIC_PASSPORT_NODE_LIMIT = 4000;

const SCRUBBED = "";

const KEEP_RANK = {
  self: 0,
  mine: 1,
  circles: 2,
  unexplored: 3,
} satisfies Record<PassportBand, number>;

interface IndexedNode {
  readonly node: PassportNode;
  readonly index: number;
}

const byIndex = Order.mapInput(Order.number, ({ index }: IndexedNode) => index);

const byKeepPriority = Order.combineAll([
  Order.mapInput(Order.number, ({ node }: IndexedNode) => KEEP_RANK[node.band]),
  Order.mapInput(Order.reverse(Order.number), ({ node }: IndexedNode) => node.salience),
  byIndex,
]);

const capNodes = (passport: Passport) => {
  if (passport.nodes.length <= PUBLIC_PASSPORT_NODE_LIMIT) return passport;

  const [kept] = Array.splitNonEmptyAt(
    Array.sort(
      Array.map(passport.nodes, (node, index) => ({ node, index })),
      byKeepPriority,
    ),
    PUBLIC_PASSPORT_NODE_LIMIT,
  );
  const ordered = Array.sort(kept, byIndex);
  const indexOf = HashMap.fromIterable(
    Array.map(ordered, ({ index }, position) => [index, position] as const),
  );
  const remap = (index: number) => HashMap.get(indexOf, index);

  return {
    ...passport,
    nodes: Array.map(ordered, ({ node }) => node),
    edges: Array.filterMap(passport.edges, (edge) =>
      Option.map(Option.all([remap(edge.source), remap(edge.target)]), ([source, target]) => ({
        ...edge,
        source,
        target,
      })),
    ),
    chapters: {
      ...passport.chapters,
      people: pipe(
        Option.fromNullable(passport.chapters.people),
        Option.map(
          Array.map((person) => ({
            ...person,
            node: Option.getOrNull(Option.flatMap(Option.fromNullable(person.node), remap)),
          })),
        ),
        Option.getOrNull,
      ),
    },
  } satisfies Passport;
};

const opaqueNodeId = (index: number) => `n${index.toString(36)}`;

const faceSeed = (salt: string, ordinal: number) =>
  `f${Math.abs(Hash.string(`${salt}\u001f${ordinal}`)).toString(36)}${ordinal.toString(36)}`;

const otherMemberIds = (passport: Passport) =>
  pipe(
    [
      ...Array.filterMap(passport.nodes, ({ memberId }) => Option.fromNullable(memberId)),
      ...Array.map(passport.chapters.people ?? [], ({ memberId }) => memberId),
    ],
    Array.filter((memberId) => memberId !== passport.bearer.memberId),
    Array.dedupe,
  );

const faceSeeds = (passport: Passport, salt: string) =>
  HashMap.fromIterable(
    Array.map(
      otherMemberIds(passport),
      (memberId, ordinal) => [memberId, faceSeed(salt, ordinal)] as const,
    ),
  );

const scrubBearer = ({ memberId, name, firstName, avatar, joinedAt, workspace }: PassportBearer) =>
  ({
    memberId,
    name,
    firstName,
    avatar,
    joinedAt,
    workspace: { name: workspace.name, logo: workspace.logo },
  }) satisfies PassportBearer;

const scrubTerritory = ({ id, kind, angleStart, angleEnd, size, affinity }: PassportTerritory) =>
  ({ id, kind, name: SCRUBBED, angleStart, angleEnd, size, affinity }) satisfies PassportTerritory;

const scrubEdge = ({ source, target, firstSeenAt }: PassportEdge) =>
  ({ source, target, relation: SCRUBBED, firstSeenAt }) satisfies PassportEdge;

interface ScrubPassportOptions {
  readonly showPeople: boolean;
  readonly salt: string;
}

export const scrubPassport = (uncapped: Passport, { showPeople, salt }: ScrubPassportOptions) => {
  const passport = capNodes(uncapped);
  const bearer = scrubBearer(passport.bearer);
  const seeds = faceSeeds(passport, salt);

  const personKey = (memberId: string) =>
    memberId === bearer.memberId || showPeople
      ? memberId
      : Option.getOrElse(HashMap.get(seeds, memberId), () => SCRUBBED);

  const shownPerson = (node: PassportNode) =>
    showPeople && node.type === "person" && node.memberId !== null;

  const nodeName = (node: PassportNode) => {
    if (node.band === "self") return bearer.name;

    return shownPerson(node) ? node.name : SCRUBBED;
  };

  const scrubNode = (node: PassportNode, index: number) =>
    ({
      id: opaqueNodeId(index),
      name: nodeName(node),
      type: node.type,
      band: node.band,
      angle: node.angle,
      radius: node.radius,
      span: node.span,
      salience: node.salience,
      territory: node.territory,
      firstSeenAt: node.firstSeenAt,
      memberId: Option.getOrNull(Option.map(Option.fromNullable(node.memberId), personKey)),
      avatar: node.band === "self" || shownPerson(node) ? node.avatar : null,
    }) satisfies PassportNode;

  const scrubPerson = (person: PassportPerson) =>
    ({
      memberId: personKey(person.memberId),
      node: person.node,
      name: showPeople ? person.name : SCRUBBED,
      avatar: showPeople ? person.avatar : null,
      score: person.score,
      sharedConversations: person.sharedConversations,
      sharedDecisions: person.sharedDecisions,
      sharedCalls: person.sharedCalls,
      directMessages: person.directMessages,
    }) satisfies PassportPerson;

  return {
    bearer,
    timeline: { startAt: passport.timeline.startAt, endAt: passport.timeline.endAt },
    readout: {
      circles: passport.readout.circles,
      circleJoinedAt: passport.readout.circleJoinedAt,
      people: passport.readout.people,
      things: passport.readout.things,
    },
    territories: Array.map(passport.territories, scrubTerritory),
    nodes: Array.map(passport.nodes, scrubNode),
    edges: Array.map(passport.edges, scrubEdge),
    chapters: {
      people: pipe(
        Option.fromNullable(passport.chapters.people),
        Option.map(Array.map(scrubPerson)),
        Option.getOrNull,
      ),
      territory: passport.chapters.territory,
      decisions: passport.chapters.decisions,
    },
  } satisfies Passport;
};

interface HidePassportPeopleOptions {
  readonly salt: string;
  readonly shownMemberIds: HashSet.HashSet<string>;
}

export const hidePassportPeople = (
  passport: Passport,
  { salt, shownMemberIds }: HidePassportPeopleOptions,
) => {
  const seeds = faceSeeds(passport, salt);

  const hidden = (memberId: string) =>
    memberId !== passport.bearer.memberId && !HashSet.has(shownMemberIds, memberId);
  const seedOf = (memberId: string) =>
    Option.getOrElse(HashMap.get(seeds, memberId), () => SCRUBBED);

  return {
    ...passport,
    nodes: Array.map(passport.nodes, (node) =>
      node.memberId !== null && hidden(node.memberId)
        ? { ...node, name: SCRUBBED, avatar: null, memberId: seedOf(node.memberId) }
        : node,
    ),
    chapters: {
      ...passport.chapters,
      people: pipe(
        Option.fromNullable(passport.chapters.people),
        Option.map(
          Array.map((person) =>
            hidden(person.memberId)
              ? { ...person, name: SCRUBBED, avatar: null, memberId: seedOf(person.memberId) }
              : person,
          ),
        ),
        Option.getOrNull,
      ),
    },
  } satisfies Passport;
};
