import type { StoredStoryPayload } from "@reintersect/background-jobs";
import type { StoryAudience } from "@reintersect/effect/schema";
import type { PurgeEvidenceRef } from "@reintersect/story-doc";
import type { LiveLink } from "./liveness";
import type { PlacedRef } from "./storyPlaces";
import {
  audienceOf,
  filterCovered,
  gateOfConversation,
  loadAgentChatGates,
  loadUngatedCircleIds,
} from "@reintersect/background-jobs/stories/access";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { DbError } from "#errors/index";
import { splitStoryKeys } from "#publicLinks/snapshot/storyKeys";
import { loadActiveStoryPeople } from "#publicLinks/snapshot/storyPeople";
import { pruneStoredStory, publicStory, storyEvidenceKeys } from "./readStory";
import { loadLiveFileKeys, loadStoryPlaces } from "./storyPlaces";

const liveFailure = () => new DbError({ message: "Failed to check what a shared story quotes" });

interface PeeredCircleIdsOptions {
  readonly organizationId: string;
  readonly teamIds: ReadonlyArray<string>;
}

const loadPeeredCircleIds = Effect.fn("publicLinks.story.peeredCircles")(function* ({
  organizationId,
  teamIds,
}: PeeredCircleIdsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(teamIds)) return HashSet.empty<string>();

  const circles = yield* db.team.findMany({
    where: {
      id: { in: Array.dedupe(teamIds) },
      orgId: organizationId,
      OR: [{ external: true }, { connectPeer: { isNot: null } }],
    },
    select: { id: true },
  });

  return HashSet.fromIterable(Array.map(circles, ({ id }) => id));
});

export interface LoadLiveStoryRefsOptions {
  readonly organizationId: string;
  readonly audience: Option.Option<StoryAudience>;
  readonly refs: ReadonlyArray<PurgeEvidenceRef>;
}

export const loadLiveStoryRefs = Effect.fn("publicLinks.story.liveRefs")(function* ({
  organizationId,
  audience,
  refs,
}: LoadLiveStoryRefsOptions) {
  if (Option.isNone(audience) || !Array.isNonEmptyReadonlyArray(refs)) {
    return HashSet.empty<string>();
  }

  const placed = yield* loadStoryPlaces({ organizationId, refs });
  const peered = yield* loadPeeredCircleIds({
    organizationId,
    teamIds: Array.filterMap(placed, ({ teamId }) => Option.fromNullable(teamId)),
  });
  const places = Array.filter(
    placed,
    ({ teamId }) => teamId === null || !HashSet.has(peered, teamId),
  );
  const ungated = yield* loadUngatedCircleIds({
    organizationId,
    teamIds: Array.filterMap(places, ({ teamId }) => Option.fromNullable(teamId)),
  });
  const chatGates = yield* loadAgentChatGates({
    organizationId,
    ids: Array.filterMap(places, ({ agentConversationId }) =>
      Option.fromNullable(agentConversationId),
    ),
  });

  const gateOf = ({ teamId, agentConversationId }: PlacedRef) =>
    Option.orElse(
      Option.map(Option.fromNullable(teamId), (circleId) =>
        gateOfConversation({ teamId: circleId }, ungated),
      ),
      () =>
        Option.flatMap(Option.fromNullable(agentConversationId), (chatId) =>
          HashMap.get(chatGates, chatId),
        ),
    );
  const gated = Array.filterMap(places, (place) =>
    Option.map(gateOf(place), (gate) => ({ key: place.key, gate })),
  );
  const covered = yield* filterCovered({
    organizationId,
    audience: audience.value,
    gates: Array.dedupe(Array.map(gated, ({ gate }) => gate)),
  });

  return pipe(
    Array.filter(gated, ({ gate }) => Array.contains(covered, gate)),
    Array.map(({ key }) => key),
    HashSet.fromIterable,
  );
}, Effect.mapError(liveFailure));

export interface LoadStoryLivenessOptions {
  readonly payload: StoredStoryPayload;
  readonly organizationId: string;
  readonly audience: Option.Option<StoryAudience>;
}

export const loadStoryLiveness = Effect.fn("publicLinks.story.liveness")(function* ({
  payload,
  organizationId,
  audience,
}: LoadStoryLivenessOptions) {
  const { refs, fileIds } = splitStoryKeys(storyEvidenceKeys(payload));

  const { liveRefs, liveFiles, activePeople } = yield* Effect.all(
    {
      liveRefs: loadLiveStoryRefs({ organizationId, audience, refs }),
      liveFiles: loadLiveFileKeys({ organizationId, fileIds }),
      activePeople: loadActiveStoryPeople({
        organizationId,
        actorIds: Array.map(payload.masthead.people, ({ id }) => id),
      }),
    },
    { concurrency: 3 },
  );

  return {
    liveKeys: HashSet.union(liveRefs, liveFiles),
    activePeople: HashSet.fromIterable(activePeople),
  };
}, Effect.mapError(liveFailure));

type StoryAudienceFields = Pick<
  NonNullable<LiveLink["story"]>,
  | "audienceKind"
  | "audienceTeamId"
  | "audiencePairAId"
  | "audiencePairBId"
  | "audienceAgentConversationId"
  | "audienceMemberId"
>;

export interface HonourStoryDeletesOptions {
  readonly payload: StoredStoryPayload;
  readonly organizationId: string;
  readonly story: StoryAudienceFields | null;
}

export const honourStoryDeletes = Effect.fn("publicLinks.story.honourDeletes")(function* ({
  payload,
  organizationId,
  story,
}: HonourStoryDeletesOptions) {
  const liveness = yield* loadStoryLiveness({
    payload,
    organizationId,
    audience: Option.flatMap(Option.fromNullable(story), audienceOf),
  });

  return publicStory(pruneStoredStory(payload, liveness));
});
