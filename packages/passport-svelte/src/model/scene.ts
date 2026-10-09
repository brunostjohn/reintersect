import type { Passport, PassportNode } from "@reintersect/effect/types/passport";
import type { PassportScene, SceneAvatarResolver } from "#types.ts";
import { Option, pipe } from "effect";
import { BAND_INDEX, BAND_SELF, NODE_TYPES, PERSON_TYPE_INDEX } from "./constants";
import { buildAdjacency } from "./graph";
import { decisionSeries, sortedTimes, weeksBetween } from "./series";
import { toSceneWorld } from "./world";

interface PublicSceneOptions {
  readonly showPeople: boolean;
}

interface SceneChaptersOptions {
  readonly passport: Passport;
  readonly weeks: Float64Array;
  readonly resolveAvatar: SceneAvatarResolver;
}

const imageAvatar: SceneAvatarResolver = (avatar) =>
  pipe(
    Option.fromNullable(avatar),
    Option.filter(({ image }) => image.length > 0),
    Option.map(({ image }) => ({ url: image, srcset: undefined })),
    Option.getOrNull,
  );

const isCountedPerson = (node: PassportNode) => node.type === "person" && node.band !== "self";

const firstSeenTimes = (nodes: ReadonlyArray<PassportNode>) =>
  sortedTimes(nodes.map((node) => node.firstSeenAt));

const toSceneEdges = (passport: Passport) => ({
  count: passport.edges.length,
  source: Uint32Array.from(passport.edges, (edge) => edge.source),
  target: Uint32Array.from(passport.edges, (edge) => edge.target),
  relation: passport.edges.map((edge) => edge.relation),
  firstSeenMs: Float64Array.from(passport.edges, (edge) => edge.firstSeenAt),
});

const toSceneChapters = ({ passport, weeks, resolveAvatar }: SceneChaptersOptions) => ({
  people: pipe(
    Option.fromNullable(passport.chapters.people),
    Option.map((people) => ({
      people: people.map((person) => ({ ...person, avatar: resolveAvatar(person.avatar) })),
    })),
    Option.getOrNull,
  ),
  territory: pipe(
    Option.fromNullable(passport.chapters.territory),
    Option.map((ids) => ({ ids })),
    Option.getOrNull,
  ),
  decisions: pipe(
    Option.fromNullable(passport.chapters.decisions),
    Option.map((decisions) => ({
      shaped: decisions.shaped,
      owned: decisions.owned,
      kept: decisions.kept,
      weekly: decisionSeries(weeks, decisions.weekly),
    })),
    Option.getOrNull,
  ),
});

export const toScene = (
  passport: Passport,
  resolveAvatar: SceneAvatarResolver = imageAvatar,
): PassportScene => {
  const { bearer, nodes, readout, timeline } = passport;
  const weeks = weeksBetween(timeline.startAt, timeline.endAt);
  const edges = toSceneEdges(passport);

  return {
    bearer: {
      memberId: bearer.memberId,
      name: bearer.name,
      firstName: bearer.firstName,
      avatar: resolveAvatar(bearer.avatar),
      joinedAtMs: bearer.joinedAt,
      workspaceName: bearer.workspace.name,
      workspaceLogo: resolveAvatar(bearer.workspace.logo),
    },
    startMs: timeline.startAt,
    endMs: timeline.endAt,
    readout: { circles: readout.circles, people: readout.people, things: readout.things },
    readoutTimes: {
      circles: sortedTimes(readout.circleJoinedAt),
      people: firstSeenTimes(nodes.filter(isCountedPerson)),
      things: firstSeenTimes(nodes.filter((node) => node.type !== "person")),
    },
    count: nodes.length,
    selfIndex: Math.max(
      0,
      nodes.findIndex((node) => node.band === "self"),
    ),
    names: nodes.map((node) => node.name),
    type: Uint8Array.from(nodes, (node) => NODE_TYPES.indexOf(node.type)),
    band: Uint8Array.from(nodes, (node) => BAND_INDEX[node.band]),
    salience: Float32Array.from(nodes, (node) => node.salience),
    territory: Uint16Array.from(nodes, (node) => node.territory),
    firstSeenMs: Float64Array.from(nodes, (node) => node.firstSeenAt),
    adjacency: buildAdjacency(nodes.length, edges),
    edges,
    territories: passport.territories.map(({ id, name }) => ({ id, name })),
    weeks,
    chapters: toSceneChapters({ passport, weeks, resolveAvatar }),
    world: toSceneWorld(passport),
  };
};

export const hidePeople = (scene: PassportScene) => ({
  ...scene,
  names: scene.names.map((name, index) =>
    index !== scene.selfIndex && scene.type[index] === PERSON_TYPE_INDEX ? "" : name,
  ),
  chapters: {
    ...scene.chapters,
    people: pipe(
      Option.fromNullable(scene.chapters.people),
      Option.map(({ people }) => ({
        people: people.map((person) => ({ ...person, name: "", avatar: null })),
      })),
      Option.getOrNull,
    ),
  },
});

export const publicScene = (scene: PassportScene, { showPeople }: PublicSceneOptions) => {
  const isSelf = (index: number) => index === scene.selfIndex && scene.band[index] === BAND_SELF;
  const isShownPerson = (index: number) => showPeople && scene.type[index] === PERSON_TYPE_INDEX;

  return {
    ...scene,
    names: scene.names.map((name, index) => (isSelf(index) || isShownPerson(index) ? name : "")),
    territories: scene.territories.map(({ id }) => ({ id, name: "" })),
    edges: { ...scene.edges, relation: scene.edges.relation.map(() => "") },
  };
};
