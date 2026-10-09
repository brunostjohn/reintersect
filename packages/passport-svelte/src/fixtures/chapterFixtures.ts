import type {
  PassportNode,
  PassportPerson,
  PassportTerritory,
} from "@reintersect/effect/types/passport";
import type { FixtureRandom, PassportFixtureOptions } from "./types";
import { Array, Order } from "effect";
import { BAND_INDEX } from "#model/constants.ts";
import { mondayOf, weeksBetween } from "#model/series.ts";
import { personName } from "./nodeFixtures";

interface ChapterOptions {
  readonly options: PassportFixtureOptions;
  readonly random: FixtureRandom;
  readonly nodes: ReadonlyArray<PassportNode>;
  readonly territories: ReadonlyArray<PassportTerritory>;
  readonly joinedAt: number;
  readonly startAt: number;
  readonly endAt: number;
}

const MAX_PEOPLE = 8;

interface LinkedPerson {
  readonly node: PassportNode;
  readonly index: number;
  readonly memberId: string;
}

const CLOSEST_FIRST = Order.combine(
  Order.mapInput(Order.number, (person: LinkedPerson) => BAND_INDEX[person.node.band]),
  Order.reverse(Order.mapInput(Order.number, (person: LinkedPerson) => person.node.salience)),
);

const BY_SCORE_DESC = Order.reverse(
  Order.mapInput(Order.number, (person: PassportPerson) => person.score),
);

const withStats = (
  random: FixtureRandom,
  person: Pick<PassportPerson, "memberId" | "node" | "name" | "avatar">,
) => {
  const sharedConversations = 1 + random.int(40);
  const sharedDecisions = random.int(12);
  const sharedCalls = random.int(10);
  const directMessages = random.int(300);

  return {
    ...person,
    score: sharedConversations + 2 * sharedDecisions + 2 * sharedCalls + directMessages / 20,
    sharedConversations,
    sharedDecisions,
    sharedCalls,
    directMessages,
  };
};

const peopleChapter = ({ options, random, nodes }: ChapterOptions) => {
  if (!options.chapters.people) return null;

  const linked = Array.sort(
    nodes.flatMap((node, index) =>
      node.type === "person" && node.band !== "self" && node.memberId !== null
        ? [{ node, index, memberId: node.memberId }]
        : [],
    ),
    CLOSEST_FIRST,
  );

  if (linked.length === 0) return null;

  const away = Math.min(2, Math.max(1, Math.floor(linked.length / 4)));
  const onMap = linked
    .slice(0, MAX_PEOPLE - away)
    .map(({ node, index, memberId }) =>
      withStats(random, { memberId, node: index, name: node.name, avatar: node.avatar }),
    );
  const offMap = Array.makeBy(away, (index) =>
    withStats(random, {
      memberId: `member-${options.seed}-away-${index}`,
      node: null,
      name: personName(random, options.longNames),
      avatar: null,
    }),
  );
  const people = Array.sort([...onMap, ...offMap], BY_SCORE_DESC);

  return Array.isNonEmptyReadonlyArray(people) ? people : null;
};

const territoryChapter = ({ options, territories }: ChapterOptions) => {
  if (!options.chapters.territory) return null;

  const ids = territories
    .filter((territory) => territory.kind === "cluster" && territory.affinity > 0)
    .filter((territory, index) => index === 0 || territory.affinity >= 0.12)
    .slice(0, 3)
    .map((territory) => territory.id);

  return Array.isNonEmptyReadonlyArray(ids) ? ids : null;
};

const decisionsChapter = ({ options, random, joinedAt, startAt, endAt }: ChapterOptions) => {
  if (!options.chapters.decisions) return null;

  const joinedWeek = mondayOf(joinedAt);
  const weekly = Array.map([...weeksBetween(startAt, endAt)], (weekStart) => {
    const active = weekStart >= joinedWeek && random.chance(0.7);
    const shaped = active ? random.int(4) : 0;
    const owned = active ? random.int(3) : 0;

    return { weekStart, shaped, owned, kept: Math.min(owned, random.int(3)) };
  });
  const total = (pick: (week: (typeof weekly)[number]) => number) =>
    weekly.reduce((sum, week) => sum + pick(week), 0);

  return {
    shaped: total((week) => week.shaped),
    owned: total((week) => week.owned),
    kept: total((week) => week.kept),
    weekly,
  };
};

export const makeChapters = (chapterOptions: ChapterOptions) => ({
  people: peopleChapter(chapterOptions),
  territory: territoryChapter(chapterOptions),
  decisions: decisionsChapter(chapterOptions),
});
