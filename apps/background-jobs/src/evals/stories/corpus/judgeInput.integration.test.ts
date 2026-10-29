import type { CorpusCircle, StoriesCorpus } from "#evals/stories/corpus/types";
import type { DetectionCluster } from "#stories/themes/types";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, HashMap, Option, Order } from "effect";
import { seedCall } from "#calls/callTestFixtures";
import { vendorSummary } from "#calls/debrief/testFixtures";
import { corpusDetectionRoom } from "#evals/stories/corpus/detection";
import { generateStoriesCorpus } from "#evals/stories/corpus/generator";
import { corpusSourceLabels, corpusThemeJudgeClusters } from "#evals/stories/corpus/judgeInput";
import { corpusStoryUnits } from "#evals/stories/corpus/units";
import { CallPlace } from "#stories/access/types";
import { loadSourceLabels } from "#stories/assign/labels";
import { loadThemeJudgeInput } from "#stories/themes/judgeInput";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";

const PARITY_TIMEOUT = { timeout: 60_000 };

const generated = generateStoriesCorpus({ seed: 1 });

const conversation = Option.getOrThrow(
  Array.findFirst(generated.conversations, ({ whereStands }) => Option.isSome(whereStands)),
);

const call = Option.getOrThrow(
  Array.findFirst(
    generated.calls,
    ({ summary, place }) => Option.isSome(summary) && CallPlace.$is("Circle")(place),
  ),
);

const chat = Option.getOrThrow(Array.head(generated.agentChats));

const dm = Option.getOrThrow(Array.head(generated.dmSessions));

const coding = Option.getOrThrow(Array.head(generated.codingSessions));

const pair = { memberAId: BRUNO_MEMBER_ID, memberBId: AUSTIN_MEMBER_ID };

const authors = [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID] as const;

const sliceCorpus = (teamName: string): StoriesCorpus => {
  const circle: CorpusCircle = {
    id: ALL_HANDS_TEAM_ID,
    key: "general",
    name: teamName,
    visibility: "public",
    connected: false,
    memberIds: [...authors],
    guestIds: [],
  };

  return {
    ...generated,
    organizationId: REINTERSECT_ORG_ID,
    circles: [circle],
    pairs: [{ key: "p1", ...pair }],
    conversations: [
      {
        ...conversation,
        circleId: ALL_HANDS_TEAM_ID,
        mentionIds: [],
        messages: Array.map(conversation.messages, (message, index) => ({
          ...message,
          authorId: authors[index % 2],
        })),
      },
    ],
    calls: [
      {
        ...call,
        place: CallPlace.Circle({ teamId: ALL_HANDS_TEAM_ID }),
        participantIds: [...authors],
        topicPostIds: [],
      },
    ],
    agentChats: [
      {
        ...chat,
        ownerId: BRUNO_MEMBER_ID,
        sharedCircleIds: [],
        sharedMemberIds: [],
        initiatedFromPostId: Option.none(),
      },
    ],
    dmSessions: [
      {
        ...dm,
        pair,
        messages: Array.map(dm.messages, (message, index) => ({
          ...message,
          authorId: authors[index % 2],
        })),
      },
    ],
    codingSessions: [{ ...coding, memberId: BRUNO_MEMBER_ID }],
  };
};

const seedSlice = (slice: StoriesCorpus) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const [post] = slice.conversations;
    const [seededCall] = slice.calls;
    const [seededChat] = slice.agentChats;
    const [session] = slice.dmSessions;
    const [codingSession] = slice.codingSessions;
    const headline = Option.getOrThrow(
      Option.map(seededCall.summary, (summary) => summary.headline),
    );

    yield* db.teamMessageBoardPost.create({
      data: {
        id: post.id,
        teamId: ALL_HANDS_TEAM_ID,
        authorId: BRUNO_MEMBER_ID,
        title: textDocument(post.title),
        content: textDocument(Array.headNonEmpty(post.messages).text),
      },
    });
    yield* db.conversationCard.create({
      data: {
        id: post.id,
        teamId: ALL_HANDS_TEAM_ID,
        titleText: post.title,
        whereStands: Option.getOrNull(post.whereStands),
        agreedStatement: Option.getOrNull(post.agreed),
      },
    });
    yield* seedCall({ callId: seededCall.id, processingStatus: "ready" });
    yield* db.call.update({
      where: { id: seededCall.id },
      data: { title: seededCall.title, summary: vendorSummary({ headline }) },
    });
    yield* db.memberAgentConversation.create({
      data: {
        id: seededChat.id,
        memberId: BRUNO_MEMBER_ID,
        organizationId: REINTERSECT_ORG_ID,
        title: seededChat.title,
      },
    });
    yield* db.memberAgentConversationSummary.create({
      data: { memberAgentConversationId: seededChat.id, summary: seededChat.summary },
    });
    yield* db.memberChatMessage.create({
      data: {
        id: session.id,
        fromMemberId: BRUNO_MEMBER_ID,
        toMemberId: AUSTIN_MEMBER_ID,
        content: textDocument(Array.headNonEmpty(session.messages).text),
      },
    });
    yield* db.agentCodingSession.create({
      data: {
        id: codingSession.id,
        organizationId: REINTERSECT_ORG_ID,
        memberId: BRUNO_MEMBER_ID,
        host: "claudeCode",
        hostSessionId: codingSession.id,
        lastEventAt: new Date(codingSession.lastAtMs),
        repositoryFullName: codingSession.repository,
        branch: codingSession.branch,
      },
    });
  });

const loadSlice = Effect.gen(function* () {
  const db = yield* PrismaService;

  const team = yield* db.team.findFirst({
    where: { id: ALL_HANDS_TEAM_ID },
    select: { name: true },
  });
  const slice = sliceCorpus(Option.getOrThrow(Option.fromNullable(team)).name);

  yield* seedSlice(slice);

  return { slice, units: corpusStoryUnits(slice) };
});

const sortedEntries = <A>(map: HashMap.HashMap<string, A>) =>
  Array.sort(
    HashMap.toEntries(map),
    Order.mapInput(Order.string, ([key]: readonly [string, A]) => key),
  );

describe("corpus judge input mirrors", () => {
  it.effect(
    "label every unit kind the way loadSourceLabels does",
    () =>
      Effect.gen(function* () {
        const { slice, units } = yield* loadSlice;

        const loaded = yield* loadSourceLabels({
          organizationId: REINTERSECT_ORG_ID,
          refs: Array.map(units, ({ draft }) => ({
            sourceKey: draft.sourceKey,
            kind: draft.kind,
            id: draft.sourceId,
          })),
        });
        const mirrored = HashMap.filter(corpusSourceLabels(slice), (_, key) =>
          HashMap.has(loaded, key),
        );

        expect(HashMap.size(loaded)).toBe(units.length);
        expect(sortedEntries(mirrored)).toEqual(sortedEntries(loaded));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    PARITY_TIMEOUT,
  );

  it.effect(
    "build the same theme judge clusters as loadThemeJudgeInput",
    () =>
      Effect.gen(function* () {
        const { slice, units } = yield* loadSlice;

        const room = corpusDetectionRoom({
          corpus: slice,
          units,
          roomKey: STORY_UNIT_WORKSPACE_ROOM,
        });
        const cluster: DetectionCluster = {
          unitKeys: Option.getOrThrow(
            Array.match(Array.fromIterable(HashMap.keys(room.units)), {
              onEmpty: () => Option.none(),
              onNonEmpty: (keys) => Option.some(Array.sort(keys, Order.string)),
            }),
          ),
          centroid: Option.none(),
        };

        const loaded = yield* loadThemeJudgeInput({
          organizationId: REINTERSECT_ORG_ID,
          room,
          clusters: [cluster],
          proposals: [],
        });
        const mirrored = corpusThemeJudgeClusters({
          room,
          clusters: [cluster],
          labels: corpusSourceLabels(slice),
        });

        expect(cluster.unitKeys.length).toBeGreaterThanOrEqual(2);
        expect(mirrored).toEqual(loaded.entries);
        expect(loaded.stories).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    PARITY_TIMEOUT,
  );
});
