import type { Passport, PassportNode } from "#schema/passport";
import type { PassportPersonDraft, PassportSubject } from "./types";
import { AgentMemory, memberGraphKey } from "@reintersect/agent-memory";
import { Array, Clock, Effect, HashMap, Option, Predicate, pipe } from "effect";
import { passportBearer } from "./bearer";
import { PASSPORT_MIN_NODES } from "./constants";
import { decisionEvents, decisionsChapter } from "./decisions";
import { passportEdges } from "./edges";
import { layoutPassport } from "./layout";
import { passportMembers } from "./members";
import { buildPassportNodes, passportNodeIndex } from "./nodes";
import { peopleChapter } from "./people";
import { passportSeed } from "./random";
import { detectTerritories, territoryChapter, weightedPairs } from "./territories";

interface PeopleOnMapOptions {
  readonly people: Array.NonEmptyReadonlyArray<PassportPersonDraft>;
  readonly idOf: HashMap.HashMap<string, string>;
  readonly nodes: ReadonlyArray<PassportNode>;
}

const peopleOnMap = ({ people, idOf, nodes }: PeopleOnMapOptions) => {
  const indexOf = passportNodeIndex(nodes);

  return Array.map(people, (person) => ({
    ...person,
    node: pipe(
      HashMap.get(idOf, memberGraphKey(person.memberId)),
      Option.flatMap((id) => HashMap.get(indexOf, id)),
      Option.getOrNull,
    ),
  }));
};

interface TimelineStartOptions {
  readonly joinedAt: number;
  readonly nodes: ReadonlyArray<PassportNode>;
}

const timelineStart = ({ joinedAt, nodes }: TimelineStartOptions) =>
  pipe(
    nodes,
    Array.filter((node) => node.band === "mine"),
    Array.reduce(joinedAt, (earliest, node) => Math.min(earliest, node.firstSeenAt)),
  );

export const computePassport = Effect.fn("passport.compute")(function* (subject: PassportSubject) {
  const memory = yield* AgentMemory;

  const startedAt = yield* Clock.currentTimeMillis;
  const found = yield* passportBearer(subject);

  if (Option.isNone(found)) return Option.none<Passport>();

  const { bearer, circleIds, circleJoinedAt } = found.value;
  const [graph, people, events] = yield* Effect.all(
    [
      memory.graph.readable({ subject }),
      peopleChapter({ subject, circleIds }),
      decisionEvents({ subject, circleIds }),
    ],
    { concurrency: 3 },
  );
  const members = yield* passportMembers({
    subject,
    memberIds: pipe(
      graph.nodes,
      Array.filterMap((node) => Option.fromNullable(node.memberId)),
      Array.dedupe,
    ),
  });
  const built = buildPassportNodes({ graph, bearer, members, orgId: subject.orgId });

  if (built.nodes.length - 1 < PASSPORT_MIN_NODES) return Option.none<Passport>();

  const seed = passportSeed(subject.memberId);
  const { groups, territoryOf } = detectTerritories({
    nodes: built.nodes,
    pairs: weightedPairs({ graph, idOf: built.idOf }),
    seed,
  });
  const { territories, nodes } = layoutPassport({ nodes: built.nodes, groups, territoryOf, seed });
  const edges = passportEdges({ graph, idOf: built.idOf, nodes });

  const endAt = yield* Clock.currentTimeMillis;
  const startAt = timelineStart({ joinedAt: bearer.joinedAt, nodes });
  const chapters = {
    people: Option.getOrNull(
      Option.map(people, (drafts) => peopleOnMap({ people: drafts, idOf: built.idOf, nodes })),
    ),
    territory: Option.getOrNull(territoryChapter(territories)),
    decisions: Option.getOrNull(decisionsChapter({ events, startAt, endAt })),
  };

  if (Array.every([chapters.people, chapters.territory, chapters.decisions], Predicate.isNull)) {
    return Option.none<Passport>();
  }

  const passport = {
    bearer,
    timeline: { startAt, endAt },
    readout: {
      circles: circleJoinedAt.length,
      circleJoinedAt,
      people: Array.countBy(nodes, (node) => node.band !== "self" && node.type === "person"),
      things: Array.countBy(nodes, (node) => node.band !== "self" && node.type !== "person"),
    },
    territories,
    nodes,
    edges,
    chapters,
  } satisfies Passport;

  yield* Effect.annotateCurrentSpan({
    "passport.nodes": nodes.length,
    "passport.edges": edges.length,
    "passport.territories": territories.length,
    "passport.compute_ms": endAt - startedAt,
  });

  return Option.some<Passport>(passport);
});
