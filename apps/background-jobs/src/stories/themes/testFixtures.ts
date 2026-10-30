import type { EdgeSignals, StoryEdgeUnit, StoryUnitVector } from "./types.ts";
import { Array, Option } from "effect";
import { STORY_EMBEDDING_DIMENSIONS } from "./types.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

const BASE_MS = Date.parse("2026-07-01T09:00:00.000Z");

const SPREADS = [0.4, 0.7, 1, 1.4];

const CLUSTER_SIZES = [22, 14, 10, 6];

const PARTICIPANT_SETS = [
  ["member:a", "member:b"],
  ["member:b", "member:c"],
  ["member:a", "member:c"],
];

const hashNoise = (seed: number) => {
  const raw = Math.sin(seed * 12.9898 + 78.233) * 43_758.5453;

  return raw - Math.floor(raw) - 0.5;
};

const noiseVector = (seed: number) =>
  Array.makeBy(STORY_EMBEDDING_DIMENSIONS, (index) => hashNoise(seed * 1031 + index));

const SHARED_DIRECTION = noiseVector(1);

const centerOf = (cluster: number) =>
  Array.zipWith(SHARED_DIRECTION, noiseVector(100 + cluster), (shared, own) => 0.6 * shared + own);

const memberVector = (cluster: number, member: number) =>
  Array.zipWith(
    centerOf(cluster),
    noiseVector(1000 + cluster * 100 + member),
    (center, noise) => center + SPREADS[member % SPREADS.length] * noise,
  );

const fixtureUnit = (unitKey: string, overrides: Partial<StoryEdgeUnit>): StoryEdgeUnit => ({
  unitKey,
  embedding: Option.none(),
  participantIds: [],
  entityKeys: [],
  resourceKeys: [],
  startedAt: new Date(BASE_MS),
  lastActivityAt: new Date(BASE_MS + DAY_MS),
  ...overrides,
});

export const memberKey = (cluster: number, member: number) =>
  `conv:c${cluster}-${String(member).padStart(2, "0")}`;

const clusterMember = (cluster: number, member: number) => {
  const startMs = BASE_MS + ((member * 7 + cluster * 13) % 90) * DAY_MS;

  return fixtureUnit(memberKey(cluster, member), {
    embedding: Option.some(memberVector(cluster, member)),
    participantIds: PARTICIPANT_SETS[member % PARTICIPANT_SETS.length],
    entityKeys: [
      "org:everyone",
      ...(member % 4 === 0 ? [`project:c${cluster}`] : []),
      ...(member % 5 === 0 ? ["system:shared"] : []),
    ],
    resourceKeys: [
      ...(member % 6 === 0 ? [`linear:C${cluster}`] : []),
      ...(member % 7 === 0 ? ["web:wiki"] : []),
    ],
    startedAt: new Date(startMs),
    lastActivityAt: new Date(startMs + DAY_MS),
  });
};

const TWIN_VECTOR = memberVector(1, 3);

const ROOM_UNITS: ReadonlyArray<StoryEdgeUnit> = [
  ...Array.flatMap(CLUSTER_SIZES, (size, cluster) =>
    Array.makeBy(size, (member) => clusterMember(cluster, member)),
  ),
  clusterMember(0, 0),
  fixtureUnit("conv:hub", {
    embedding: Option.some(centerOf(0)),
    participantIds: ["member:a", "member:b", "member:c"],
    entityKeys: ["project:c0"],
  }),
  fixtureUnit("conv:twin-a", { embedding: Option.some(TWIN_VECTOR) }),
  fixtureUnit("conv:twin-b", { embedding: Option.some(TWIN_VECTOR) }),
  fixtureUnit("conv:silent", { entityKeys: ["project:c0"], resourceKeys: ["linear:C0"] }),
  fixtureUnit("conv:zero", {
    embedding: Option.some(Array.makeBy(STORY_EMBEDDING_DIMENSIONS, () => 0)),
  }),
  fixtureUnit("conv:narrow", { embedding: Option.some([1, 0, 0]) }),
];

export const ROOM_SIGNALS: EdgeSignals = {
  units: ROOM_UNITS,
  explicit: [
    { kind: "mention", source: memberKey(0, 1), target: memberKey(2, 3) },
    { kind: "callTopic", source: memberKey(1, 2), target: "conv:hub" },
    { kind: "merged", source: "conv:silent", target: memberKey(3, 1) },
    { kind: "overlap", source: memberKey(0, 5), target: memberKey(0, 6) },
    { kind: "mention", source: memberKey(0, 7), target: memberKey(0, 7) },
    { kind: "mention", source: memberKey(0, 8), target: "conv:outside" },
  ],
  similar: [
    { source: memberKey(0, 2), target: memberKey(1, 4), score: 0.62 },
    { source: memberKey(2, 1), target: memberKey(3, 2), score: 0.4 },
    { source: "conv:hub", target: memberKey(0, 3), score: 0.9 },
  ],
};

export const ROOM_OWNERS = [
  "conv:hub",
  memberKey(0, 4),
  memberKey(0, 5),
  memberKey(1, 3),
  memberKey(2, 0),
  memberKey(3, 5),
  "conv:twin-a",
  "conv:silent",
  "conv:zero",
  "conv:missing",
];

export const ROOM_VECTORS: ReadonlyArray<StoryUnitVector> = Array.filterMap(
  ROOM_UNITS,
  ({ unitKey, embedding }) => Option.map(embedding, (vector) => ({ unitKey, vector })),
);
