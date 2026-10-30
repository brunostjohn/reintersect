import type { StoryExplicitLink } from "#stories/themes/types";
import type { CandidateStory, CascadeEdge, CascadeLink, VoteRoom } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, HashMap, HashSet, Option, Order, pipe, Record } from "effect";
import { roomNeighborhoods, STORY_DETECTION_SEMANTIC } from "#stories/themes/edges";
import { loadEdgeSignals } from "#stories/themes/features";
import { storyOwnerNeighborhoods } from "#stories/themes/ownerNeighborhoods";
import { makeSlicedPause } from "#stories/themes/slices";
import { crossRoomKeysOf, loadCrossRooms, roomUnitsWhere } from "./crossRooms.ts";
import { STORY_ASSIGN_VOTE_NEIGHBORS } from "./thresholds.ts";
import { STORY_STRUCTURAL_LINK_KINDS } from "./types.ts";

interface LoadRoomEdgesOptions {
  readonly organizationId: string;
  readonly roomKey: string;
  readonly unitKeys: ReadonlyArray<string>;
  readonly anchorKeys: ReadonlyArray<string>;
  readonly nowMs: number;
}

interface LoadVoteRoomOptions {
  readonly organizationId: string;
  readonly roomKey: string;
  readonly unitKeys: ReadonlyArray<string>;
  readonly candidates: ReadonlyArray<CandidateStory>;
  readonly targetStories: ReadonlyArray<CandidateStory>;
}

interface OwnedEdge {
  readonly owner: string;
  readonly edge: CascadeEdge;
}

const STRUCTURAL_KINDS = HashSet.fromIterable<string>(STORY_STRUCTURAL_LINK_KINDS);

const OWNER_PATH_ROOM_MULTIPLE = 8;

const pairKey = (left: string, right: string) =>
  Array.join(Array.sort([left, right], Order.string), "\u0000");

const linkRolesOf = (links: ReadonlyArray<StoryExplicitLink>) =>
  Array.reduce(links, HashMap.empty<string, CascadeLink>(), (roles, { source, target, kind }) =>
    HashMap.modifyAt(roles, pairKey(source, target), (current) =>
      Option.some<CascadeLink>(
        HashSet.has(STRUCTURAL_KINDS, kind) || Option.contains(current, "structural")
          ? "structural"
          : "strong",
      ),
    ),
  );

const mergedEdge = (edges: Array.NonEmptyReadonlyArray<CascadeEdge>) => ({
  unitKey: Array.headNonEmpty(edges).unitKey,
  weight: Array.max(
    Array.map(edges, ({ weight }) => weight),
    Order.number,
  ),
  link: pipe(
    Array.findFirst(edges, ({ link }) => link !== "none"),
    Option.map(({ link }) => link),
    Option.getOrElse((): CascadeLink => "none"),
  ),
});

export const anchorKeysOf = (candidates: ReadonlyArray<CandidateStory>) =>
  pipe(
    candidates,
    Array.flatMap(({ activeUnitKeys }) => HashSet.toValues(activeUnitKeys)),
    HashSet.fromIterable,
    Array.fromIterable,
  );

export const loadRoomEdges = Effect.fn("stories.assign.roomEdges")(function* ({
  organizationId,
  roomKey,
  unitKeys,
  anchorKeys,
  nowMs,
}: LoadRoomEdgesOptions) {
  const db = yield* PrismaService;

  const roomRows = yield* db.storyUnit.findMany({
    where: roomUnitsWhere({ organizationId, roomKey, nowMs, anchorKeys }),
    select: { sourceKey: true },
  });
  const signals = yield* loadEdgeSignals({
    organizationId,
    roomKey,
    unitKeys: [...unitKeys, ...Array.map(roomRows, ({ sourceKey }) => sourceKey)],
  });
  const pause = yield* makeSlicedPause;

  const owners = HashSet.fromIterable(unitKeys);
  const roles = linkRolesOf(signals.explicit);
  const ownerPath = HashSet.size(owners) * OWNER_PATH_ROOM_MULTIPLE <= signals.units.length;
  const neighborhoodOptions = {
    signals,
    semantic: STORY_DETECTION_SEMANTIC,
    nearestCount: STORY_ASSIGN_VOTE_NEIGHBORS,
    pause,
  };
  const { graph, nearest } = yield* Effect.if(ownerPath, {
    onTrue: () =>
      storyOwnerNeighborhoods({ ...neighborhoodOptions, owners: HashSet.toValues(owners) }),
    onFalse: () => roomNeighborhoods(neighborhoodOptions),
  });
  const graphEdges = pipe(
    graph.edges,
    Array.flatMap(({ source, target, weight }) => [
      { owner: source, unitKey: target, weight },
      { owner: target, unitKey: source, weight },
    ]),
    Array.filter(({ owner }) => HashSet.has(owners, owner)),
    Array.map(
      ({ owner, unitKey, weight }): OwnedEdge => ({
        owner,
        edge: {
          unitKey,
          weight,
          link: Option.getOrElse(
            HashMap.get(roles, pairKey(owner, unitKey)),
            (): CascadeLink => "none",
          ),
        },
      }),
    ),
  );
  const nearestEdges = pipe(
    Array.fromIterable(nearest),
    Array.filter(([owner]) => HashSet.has(owners, owner)),
    Array.flatMap(([owner, ranked]) =>
      Array.map(
        ranked,
        ({ unitKey, weight }): OwnedEdge => ({ owner, edge: { unitKey, weight, link: "none" } }),
      ),
    ),
  );

  yield* Effect.annotateCurrentSpan({
    "stories.assign.room_units": signals.units.length,
    "stories.assign.owner_path": ownerPath,
  });

  return {
    edgesByUnit: pipe(
      [...graphEdges, ...nearestEdges],
      Array.groupBy(({ owner }) => owner),
      Record.map((owned) =>
        pipe(
          Array.map(owned, ({ edge }) => edge),
          Array.groupBy(({ unitKey }) => unitKey),
          Record.values,
          Array.map(mergedEdge),
        ),
      ),
    ),
    vectors: Array.getSomes(Array.map(signals.units, ({ embedding }) => embedding)),
  };
});

export const loadVoteRoom = Effect.fn("stories.assign.voteRoom")(function* ({
  organizationId,
  roomKey,
  unitKeys,
  candidates,
  targetStories,
}: LoadVoteRoomOptions) {
  const nowMs = yield* Clock.currentTimeMillis;

  const anchorKeys = anchorKeysOf(candidates);
  const own = yield* loadRoomEdges({ organizationId, roomKey, unitKeys, anchorKeys, nowMs });
  const crossRooms = yield* loadCrossRooms({
    organizationId,
    roomKeys: Array.filter(crossRoomKeysOf(targetStories), (key) => key !== roomKey),
    anchorKeys,
    nowMs,
  });

  return { ...own, crossRooms } satisfies VoteRoom;
});
